extends "res://common/slam_base.gd"

const IMPACT_FRAME := 6

var palm_root: Node3D
var halo_plane: MeshInstance3D
var halo_mat: ShaderMaterial
var shaft_nodes: Array[MeshInstance3D] = []
var shaft_mat: StandardMaterial3D

var impact_root: Node3D
var seal_ring: MeshInstance3D
var seal_ring_mat: StandardMaterial3D
var inner_ring: MeshInstance3D
var inner_ring_mat: StandardMaterial3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial
var lotus_petals: Array[Node3D] = []
var crack_wedges: Array[MeshInstance3D] = []
var shards: Array[Dictionary] = []
var orbs: Array[Dictionary] = []


func _get_seed() -> int:
	return 888001


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 3.35, 9.6), Vector3(0.0, 1.05, 0.0), 40.0)
	key_light.light_color = Color(1.0, 0.90, 0.65)
	key_light.light_energy = 1.95
	rim_light.light_color = Color(1.0, 0.84, 0.42)
	rim_light.light_energy = 1.25

	var gold_main := _make_mat(Color("FFC93C"), 0.22, 0.48, Color("FFB703"), 0.42)
	var gold_bright := _make_mat(Color("FFF08A"), 0.14, 0.52, Color("FFD447"), 0.62)
	var bronze_dark := _make_mat(Color("B86E18"), 0.28, 0.45, Color("D97706"), 0.20)
	var seal_red := _make_mat(Color("DC2626"), 0.22, 0.15, Color("EF4444"), 1.25)

	# Keep shaft_nodes empty (replaced by feathered halo_plane glow for clean luxury silhouette)
	shaft_mat = _make_mat(Color("FFE999"), 0.2, 0.0, Color("FFD452"), 1.0, 0.0, true)

	# Colossal Gilded Buddha Palm facing slightly forward & downward
	palm_root = Node3D.new()
	world_root.add_child(palm_root)

	# Radiant halo disc behind the hand
	halo_mat = _make_radial_glow_mat(Color("FFD859"), 1.85, 0.0, true)
	halo_plane = _add_plane(palm_root, Vector3(0.0, 0.35, -0.58), Vector2(4.6, 4.6), halo_mat, Vector3(90.0, 0.0, 0.0))

	var hand_group := Node3D.new()
	hand_group.rotation_degrees = Vector3(-18.0, 0.0, 0.0)
	palm_root.add_child(hand_group)

	# Wrist cuff with sculpted lotus bracelet
	_add_cyl(hand_group, Vector3(0.0, -0.95, 0.0), 0.62, 0.72, 0.60, gold_main, Vector3.ZERO, 20)
	_add_torus(hand_group, Vector3(0.0, -0.78, 0.0), 0.56, 0.70, bronze_dark, Vector3.ZERO, 24)
	for i in range(8):
		var ba := (float(i) / 8.0) * TAU
		_add_sphere(hand_group, Vector3(cos(ba) * 0.68, -0.78, sin(ba) * 0.68), 0.11, gold_bright, Vector3.ONE, 12)

	# Rounded plump gilded palm slab + beveled pads
	_add_sphere(hand_group, Vector3(0.0, 0.08, 0.0), 0.96, gold_main, Vector3(1.02, 1.05, 0.44), 24)
	_add_sphere(hand_group, Vector3(-0.34, -0.18, 0.16), 0.48, gold_bright, Vector3(1.0, 1.1, 0.52), 18)
	_add_sphere(hand_group, Vector3(0.36, -0.22, 0.14), 0.42, gold_bright, Vector3(0.95, 1.05, 0.48), 18)

	# Glowing sacred crimson-gold lotus seal emblem engraved in palm center
	_add_torus(hand_group, Vector3(0.0, 0.05, 0.42), 0.22, 0.30, gold_bright, Vector3(90.0, 0.0, 0.0), 24)
	_add_cyl(hand_group, Vector3(0.0, 0.05, 0.40), 0.20, 0.20, 0.06, seal_red, Vector3(90.0, 0.0, 0.0), 20)
	_add_box(hand_group, Vector3(0.0, 0.05, 0.44), Vector3(0.24, 0.07, 0.04), gold_bright)
	_add_box(hand_group, Vector3(0.0, 0.05, 0.44), Vector3(0.07, 0.24, 0.04), gold_bright)

	# 4 articulated gilded fingers (Index, Middle, Ring, Pinky)
	var finger_specs := [
		{"x": -0.66, "y": 0.96, "h": 1.08, "r": 0.185, "rz": 7.0},
		{"x": -0.22, "y": 1.12, "h": 1.26, "r": 0.195, "rz": 1.5},
		{"x": 0.23, "y": 1.06, "h": 1.16, "r": 0.188, "rz": -3.0},
		{"x": 0.64, "y": 0.84, "h": 0.92, "r": 0.165, "rz": -10.0},
	]
	for fs in finger_specs:
		var fn := Node3D.new()
		fn.position = Vector3(float(fs["x"]), float(fs["y"]), 0.02)
		fn.rotation_degrees = Vector3(6.0, 0.0, float(fs["rz"]))
		hand_group.add_child(fn)
		var r: float = float(fs["r"])
		var h: float = float(fs["h"])
		_add_capsule(fn, Vector3(0.0, h * 0.28, 0.0), r, h, gold_main, Vector3.ZERO, 16)
		# Golden joint rings
		_add_torus(fn, Vector3(0.0, h * 0.06, 0.02), r * 0.72, r * 0.98, bronze_dark, Vector3.ZERO, 16)
		_add_torus(fn, Vector3(0.0, h * 0.36, 0.02), r * 0.66, r * 0.90, gold_bright, Vector3.ZERO, 16)

	# Thumb extending outward left
	var thumb := Node3D.new()
	thumb.position = Vector3(-0.92, 0.10, 0.08)
	thumb.rotation_degrees = Vector3(8.0, 0.0, 38.0)
	hand_group.add_child(thumb)
	_add_capsule(thumb, Vector3(0.0, 0.38, 0.0), 0.21, 0.92, gold_main, Vector3.ZERO, 16)
	_add_torus(thumb, Vector3(0.0, 0.24, 0.02), 0.15, 0.21, bronze_dark, Vector3.ZERO, 16)

	# Impact ground burst root on table surface
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.04, 0.2)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("FFF5BF"), 1.65, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.03, 0.0), Vector2(4.2, 3.4), flash_mat)

	seal_ring_mat = _make_mat(Color("FFD859"), 0.15, 0.0, Color("FFBC26"), 1.6, 0.0, true)
	seal_ring = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.92, 1.02, seal_ring_mat, Vector3.ZERO, 8)
	seal_ring.visible = false

	inner_ring_mat = _make_mat(Color("FFF2B2"), 0.15, 0.0, Color("FFE066"), 2.0, 0.0, true)
	inner_ring = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.60, 0.68, inner_ring_mat, Vector3.ZERO, 32)
	inner_ring.visible = false

	# 8 Sculpted 3D golden lotus petals radiating outward on impact
	for i in range(8):
		var pnode := Node3D.new()
		pnode.rotation_degrees = Vector3(0.0, float(i) * 45.0, 0.0)
		var pm := _add_sphere(pnode, Vector3(0.0, 0.12, 0.72), 0.34, gold_bright if i % 2 == 0 else gold_main, Vector3(0.55, 0.20, 1.35), 14)
		pm.rotation_degrees = Vector3(-16.0, 0.0, 0.0)
		pnode.visible = false
		impact_root.add_child(pnode)
		lotus_petals.append(pnode)

	# 10 Molten-gold radial ground crack wedges
	var crack_mat := _make_mat(Color("FFCA3A"), 0.2, 0.0, Color("FF9F1C"), 2.4, 0.95, true)
	for i in range(10):
		var ang := (float(i) / 10.0) * TAU + rng.randf_range(-0.14, 0.14)
		var wedge := _add_box(impact_root, Vector3(0.0, 0.05, 0.0), Vector3(0.11, 0.04, 1.15), crack_mat, Vector3(0.0, rad_to_deg(ang), 0.0))
		wedge.visible = false
		crack_wedges.append(wedge)

	# 16 Gilded rock/gold shards bursting upward
	for i in range(16):
		var ang := (float(i) / 16.0) * TAU + rng.randf_range(-0.2, 0.2)
		var sz := rng.randf_range(0.14, 0.26)
		var sm := _add_prism(impact_root, Vector3.ZERO, Vector3(sz, sz * 1.4, sz * 0.7), gold_bright if i % 3 == 0 else bronze_dark)
		sm.visible = false
		shards.append({
			"node": sm,
			"vx": cos(ang) * rng.randf_range(2.6, 5.2),
			"vy": rng.randf_range(3.2, 5.8),
			"vz": sin(ang) * rng.randf_range(1.6, 3.0),
			"rot": Vector3(rng.randf_range(-9, 9), rng.randf_range(-9, 9), rng.randf_range(-9, 9)),
		})

	# 10 Glowing mantra golden orbs drifting outward
	var orb_mat := _make_mat(Color("FFF6C2"), 0.1, 0.0, Color("FFD447"), 2.2, 0.95, true)
	for i in range(10):
		var ang := (float(i) / 10.0) * TAU + 0.28
		var on := _add_sphere(impact_root, Vector3.ZERO, rng.randf_range(0.08, 0.14), orb_mat, Vector3.ONE, 12)
		on.visible = false
		orbs.append({
			"node": on,
			"vx": cos(ang) * rng.randf_range(2.0, 4.4),
			"vy": rng.randf_range(2.4, 5.2),
			"vz": sin(ang) * rng.randf_range(1.2, 2.6),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		palm_root.visible = false
		impact_root.visible = false
		for sh in shaft_nodes:
			sh.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	palm_root.visible = true

	if idx < IMPACT_FRAME:
		# Descending thunderously from above
		var p := float(idx) / float(IMPACT_FRAME)
		var ep := _ease_in_quad(p)
		var y := lerpf(2.85, 1.05, ep)
		palm_root.position = Vector3(0.0, y, 0.2)
		palm_root.rotation_degrees = Vector3(lerpf(12.0, -32.0, ep), 0.0, 0.0)
		palm_root.scale = Vector3.ONE * lerpf(0.75, 1.05, p)
		halo_mat.set_shader_parameter("opacity", 0.42 + p * 0.48)
		impact_root.visible = false
		set_shadow(Vector3(0.0, 0.0, 0.2), 0.65 + ep * 0.85, 0.45 + ep * 0.65, 0.10 + ep * 0.35)
		for i in range(shaft_nodes.size()):
			var sh := shaft_nodes[i]
			sh.visible = true
			sh.scale = Vector3(0.8 + p * 0.4, 1.0, 0.8 + p * 0.4)
		shaft_mat.albedo_color = Color(1.0, 0.91, 0.58, 0.18 + p * 0.32)
		return

	var dt := float(idx - IMPACT_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 29.0) / 11.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == IMPACT_FRAME:
		palm_root.position = Vector3(0.0, 0.85, 0.25)
		palm_root.rotation_degrees = Vector3(-42.0, 0.0, 0.0)
		palm_root.scale = Vector3(1.24, 0.80, 1.18)
		halo_mat.set_shader_parameter("opacity", 0.95)
		set_shadow(Vector3(0.0, 0.0, 0.2), 1.55, 1.25, 0.52)
	elif idx <= 24:
		var hp := float(idx - IMPACT_FRAME) / 18.0
		var bob := sin(hp * PI * 2.0) * 0.08 * (1.0 - hp)
		palm_root.position = Vector3(0.0, 0.98 + hp * 0.28 + bob, 0.25)
		palm_root.rotation_degrees = Vector3(lerpf(-38.0, -14.0, _ease_out_cubic(hp)), 0.0, 0.0)
		var sc := lerpf(1.16, 0.98, _ease_out_cubic(hp * 1.4))
		palm_root.scale = Vector3(sc, lerpf(0.86, 1.02, _ease_out_cubic(hp)), sc)
		halo_mat.set_shader_parameter("opacity", 0.85 * (1.0 - hp * 0.35))
		set_shadow(Vector3(0.0, 0.0, 0.2), 1.45 - hp * 0.25, 1.15 - hp * 0.20, 0.44 - hp * 0.16)
	else:
		var ep := clampf(float(idx - 25) / 15.0, 0.0, 1.0)
		palm_root.position = Vector3(0.0, 1.26 + _ease_in_quad(ep) * 3.1, 0.25)
		palm_root.rotation_degrees = Vector3(lerpf(-14.0, 10.0, ep), 0.0, 0.0)
		var fsc := maxf(0.01, 1.0 - maxf(0.0, ep - 0.35) / 0.65)
		palm_root.scale = Vector3.ONE * fsc
		halo_mat.set_shader_parameter("opacity", maxf(0.0, 0.55 * (1.0 - ep)))
		set_shadow(Vector3(0.0, 0.0, 0.2), 1.2 * fsc, 0.95 * fsc, 0.28 * (1.0 - ep))
		if ep >= 0.98:
			palm_root.visible = false

	# Vertical divine light shafts fade post-impact
	var shaft_a := clampf(0.45 * (1.0 - dt / 0.55), 0.0, 0.45)
	for sh in shaft_nodes:
		sh.visible = shaft_a > 0.01
		sh.scale = Vector3(1.0 + dt * 1.6, 1.0, 1.0 + dt * 1.6)
	shaft_mat.albedo_color = Color(1.0, 0.92, 0.60, shaft_a)

	# Radial golden impact flash
	if dt < 0.24:
		var fp := dt / 0.24
		flash_plane.visible = true
		flash_plane.scale = Vector3(0.95 + fp * 1.45, 1.0, 0.78 + fp * 1.15)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.88)
	else:
		flash_plane.visible = false

	# Octagonal seal & inner golden shockwaves
	if dt < 0.58:
		var wp := dt / 0.58
		var ewp := _ease_out_cubic(wp)
		seal_ring.visible = true
		seal_ring.scale = Vector3(0.9 + ewp * 2.9, 0.25, 0.9 + ewp * 2.3)
		seal_ring.rotation_degrees = Vector3(0.0, wp * 48.0, 0.0)
		seal_ring_mat.albedo_color = Color(1.0, 0.85, 0.35, (1.0 - wp) * 0.92)
		inner_ring.visible = true
		inner_ring.scale = Vector3(0.65 + ewp * 2.3, 0.25, 0.65 + ewp * 1.8)
		inner_ring_mat.albedo_color = Color(1.0, 0.95, 0.68, (1.0 - wp) * 0.95)
	else:
		seal_ring.visible = false
		inner_ring.visible = false

	# Blooming 3D golden lotus petals on ground
	var lotus_alpha := clampf(1.0 - maxf(0.0, (dt - 0.55) / 0.55), 0.0, 1.0)
	var spread := _ease_out_cubic(dt / 0.35)
	for i in range(lotus_petals.size()):
		var pnode := lotus_petals[i]
		pnode.visible = lotus_alpha > 0.02
		var ang := float(i) * (TAU / 8.0) + dt * 0.45
		pnode.rotation = Vector3(0.0, ang, 0.0)
		pnode.scale = Vector3.ONE * ((0.55 + spread * 0.95) * lotus_alpha)
		pnode.position = Vector3(sin(ang) * spread * 0.85, 0.06, cos(ang) * spread * 0.68)

	# Molten-gold radial cracks
	var crack_scale := clampf(_ease_out_cubic(dt / 0.16), 0.1, 1.0)
	var crack_fade := clampf(1.0 - maxf(0.0, (dt - 0.45) / 0.55), 0.0, 1.0)
	for i in range(crack_wedges.size()):
		var w := crack_wedges[i]
		w.visible = crack_fade > 0.02
		var rad := w.rotation.y
		var dist := 0.85 + crack_scale * 1.15
		w.position = Vector3(sin(rad) * dist, 0.04, cos(rad) * dist * 0.78)
		w.scale = Vector3(crack_fade, 1.0, (0.5 + crack_scale * 1.35) * crack_fade)

	# Flying gilded shards
	var bt := dt + 0.06
	for sd in shards:
		var node: Node3D = sd["node"]
		node.visible = tail > 0.01
		var py := maxf(-0.2, 0.25 + float(sd["vy"]) * bt - 0.5 * 9.8 * bt * bt)
		node.position = Vector3(float(sd["vx"]) * bt, py, float(sd["vz"]) * bt)
		node.rotation = sd["rot"] * bt
		node.scale = Vector3.ONE * tail

	# Rising golden mantra orbs
	for od in orbs:
		var node: Node3D = od["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(od["vx"]) * bt, 0.2 + float(od["vy"]) * bt * 0.55 - 0.5 * 3.0 * bt * bt, float(od["vz"]) * bt)
		node.scale = Vector3.ONE * (tail * (0.8 + sin(dt * 12.0) * 0.2))
