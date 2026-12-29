extends "res://common/slam_base.gd"

const IMPACT_FRAME := 5

var meteor_root: Node3D
var aura_sphere: MeshInstance3D
var aura_mat: ShaderMaterial
var impact_root: Node3D
var ring_orange: MeshInstance3D
var ring_orange_mat: StandardMaterial3D
var ring_red: MeshInstance3D
var ring_red_mat: StandardMaterial3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial

var flames: Array[Dictionary] = []
var rocks: Array[Dictionary] = []
var embers: Array[Dictionary] = []


func _get_seed() -> int:
	return 666111


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 3.05, 9.6), Vector3(0.0, 1.05, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.85, 0.65)
	key_light.light_energy = 2.0
	rim_light.light_color = Color(1.0, 0.55, 0.25)
	rim_light.light_energy = 1.4

	var obsidian_mat := _make_mat(Color("3F1D18"), 0.55, 0.15, Color("EA580C"), 0.35)
	var lava_mat := _make_mat(Color("FF7A00"), 0.18, 0.05, Color("FF5500"), 1.65)
	var flame_yellow := _make_mat(Color("FEF08A"), 0.15, 0.0, Color("FACC15"), 1.75, 0.92, true)
	var flame_orange := _make_mat(Color("FB923C"), 0.18, 0.0, Color("F97316"), 1.45, 0.88, true)
	var flame_red := _make_mat(Color("EF4444"), 0.20, 0.0, Color("DC2626"), 1.25, 0.85, true)
	var flame_mats := [flame_yellow, flame_orange, flame_red]

	# Volcanic magma meteor core
	meteor_root = Node3D.new()
	world_root.add_child(meteor_root)
	_add_sphere(meteor_root, Vector3.ZERO, 0.96, lava_mat, Vector3.ONE, 24)
	_add_torus(meteor_root, Vector3.ZERO, 0.72, 0.99, obsidian_mat, Vector3(24, 15, 0), 18)
	_add_torus(meteor_root, Vector3.ZERO, 0.68, 0.98, obsidian_mat, Vector3(-38, 42, 22), 18)
	_add_box(meteor_root, Vector3(-0.32, 0.28, 0.72), Vector3(0.46, 0.42, 0.32), obsidian_mat, Vector3(22, 18, 12))
	_add_box(meteor_root, Vector3(0.42, -0.26, 0.64), Vector3(0.42, 0.38, 0.30), obsidian_mat, Vector3(-18, -24, 8))

	aura_mat = _make_radial_glow_mat(Color("FF6B00"), 2.4, 0.52, false)
	aura_sphere = _add_sphere(meteor_root, Vector3.ZERO, 1.42, aura_mat, Vector3.ONE, 20)

	# Impact burst props
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.05, 0.25)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("FFE89E"), 1.65, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.03, 0.0), Vector2(4.2, 3.4), flash_mat)

	ring_orange_mat = _make_mat(Color("FDBA74"), 0.14, 0.0, Color("F97316"), 1.8, 0.0, true)
	ring_orange = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.90, 0.99, ring_orange_mat, Vector3.ZERO, 32)
	ring_orange.visible = false

	ring_red_mat = _make_mat(Color("FCA5A5"), 0.16, 0.0, Color("DC2626"), 1.5, 0.0, true)
	ring_red = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.62, 0.69, ring_red_mat, Vector3.ZERO, 32)
	ring_red.visible = false

	# 12 sculpted 3D rising flame tongues
	for i in range(12):
		var ang := (float(i) / 12.0) * TAU
		var fn := _add_prism(impact_root, Vector3.ZERO, Vector3(0.46, rng.randf_range(1.15, 1.85), 0.34), flame_mats[i % 3], Vector3(0.0, rad_to_deg(ang), 0.0))
		fn.visible = false
		flames.append({
			"node": fn,
			"ang": ang,
			"speed": rng.randf_range(2.2, 3.6),
			"h_scale": rng.randf_range(0.85, 1.35),
		})

	# 14 glowing volcanic rock shards
	for i in range(14):
		var sz := rng.randf_range(0.18, 0.32)
		var rk := _add_box(impact_root, Vector3.ZERO, Vector3(sz, sz * 0.85, sz * 1.1), obsidian_mat if i % 2 == 0 else lava_mat)
		rk.visible = false
		var ang := (float(i) / 14.0) * TAU + rng.randf_range(-0.2, 0.2)
		rocks.append({
			"node": rk,
			"vx": cos(ang) * rng.randf_range(2.8, 5.4),
			"vy": rng.randf_range(3.6, 6.2),
			"vz": sin(ang) * rng.randf_range(1.4, 2.8),
			"rot": Vector3(rng.randf_range(-10, 10), rng.randf_range(-10, 10), rng.randf_range(-10, 10)),
		})

	# 18 rising fiery embers
	for i in range(18):
		var em := _add_sphere(impact_root, Vector3.ZERO, rng.randf_range(0.07, 0.13), flame_yellow if i % 2 == 0 else flame_orange, Vector3.ONE, 10)
		em.visible = false
		var ang := (float(i) / 18.0) * TAU + rng.randf_range(-0.2, 0.2)
		embers.append({
			"node": em,
			"vx": cos(ang) * rng.randf_range(1.8, 4.8),
			"vy": rng.randf_range(2.8, 5.8),
			"vz": sin(ang) * rng.randf_range(1.2, 2.4),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		meteor_root.visible = false
		impact_root.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	meteor_root.visible = true

	if idx < IMPACT_FRAME:
		var p := float(idx) / float(IMPACT_FRAME)
		var ep := _ease_in_quad(p)
		meteor_root.position = Vector3(2.2, 2.65, -0.4).lerp(Vector3(0.0, 0.92, 0.25), ep)
		meteor_root.rotation_degrees = Vector3(p * 120.0, p * 90.0, p * 60.0)
		meteor_root.scale = Vector3.ONE * lerpf(0.84, 1.06, p)
		aura_sphere.scale = Vector3.ONE * (0.95 + p * 0.20)
		impact_root.visible = false
		set_shadow(Vector3(meteor_root.position.x, 0.0, 0.25), 0.65 + ep * 0.95, 0.50 + ep * 0.60, 0.10 + ep * 0.36)
		return

	var dt := float(idx - IMPACT_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 30.0) / 10.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == IMPACT_FRAME:
		meteor_root.position = Vector3(0.0, 0.62, 0.25)
		meteor_root.scale = Vector3(1.36, 0.72, 1.30)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.65, 1.18, 0.50)
	elif idx <= 16:
		var rp := float(idx - IMPACT_FRAME) / 11.0
		meteor_root.position = Vector3(0.0, 0.66 + sin(rp * PI) * 0.28, 0.25)
		meteor_root.rotation_degrees = Vector3(120.0 + rp * 80.0, 90.0 + rp * 60.0, 60.0)
		var sc := lerpf(1.22, 0.85, _ease_out_cubic(rp))
		meteor_root.scale = Vector3.ONE * sc
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.45 - rp * 0.3, 1.05 - rp * 0.2, 0.40 - rp * 0.16)
	else:
		var ep := clampf(float(idx - 17) / 18.0, 0.0, 1.0)
		var fsc := maxf(0.01, 0.85 * (1.0 - ep))
		meteor_root.position = Vector3(0.0, 0.72 + ep * 0.5, 0.25)
		meteor_root.scale = Vector3.ONE * fsc
		set_shadow(Vector3(0.0, 0.0, 0.25), fsc, fsc * 0.75, maxf(0.0, 0.20 * (1.0 - ep)))
		if ep >= 0.96:
			meteor_root.visible = false

	if dt < 0.22:
		var fp := dt / 0.22
		flash_plane.visible = true
		flash_plane.scale = Vector3(1.0 + fp * 1.45, 1.0, 0.8 + fp * 1.15)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.90)
	else:
		flash_plane.visible = false

	if dt < 0.50:
		var wp := dt / 0.50
		var ewp := _ease_out_cubic(wp)
		ring_orange.visible = true
		ring_orange.scale = Vector3(0.9 + ewp * 3.1, 0.25, 0.9 + ewp * 2.4)
		ring_orange_mat.albedo_color = Color(0.99, 0.73, 0.45, (1.0 - wp) * 0.92)
		ring_red.visible = true
		ring_red.scale = Vector3(0.66 + ewp * 2.4, 0.25, 0.66 + ewp * 1.9)
		ring_red_mat.albedo_color = Color(0.99, 0.65, 0.65, (1.0 - wp) * 0.90)
	else:
		ring_orange.visible = false
		ring_red.visible = false

	# Rising flame ring
	var flame_fade := clampf(1.0 - maxf(0.0, (dt - 0.35) / 0.55), 0.0, 1.0)
	var fp_spread := _ease_out_cubic(dt / 0.40)
	for fd in flames:
		var node: MeshInstance3D = fd["node"]
		node.visible = flame_fade > 0.02
		var ang: float = float(fd["ang"])
		var r := 0.55 + fp_spread * float(fd["speed"]) * 0.62
		var h := float(fd["h_scale"]) * (0.45 + sin(minf(1.0, dt / 0.45) * PI) * 0.95) * flame_fade
		node.position = Vector3(cos(ang) * r, h * 0.48, sin(ang) * r * 0.75)
		node.scale = Vector3(flame_fade, maxf(0.05, h), flame_fade)

	var bt := dt + 0.09
	for rk in rocks:
		var node: Node3D = rk["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(rk["vx"]) * bt, maxf(-0.3, 0.42 + float(rk["vy"]) * bt - 4.9 * bt * bt), float(rk["vz"]) * bt)
		node.rotation = rk["rot"] * bt
		node.scale = Vector3.ONE * tail

	for em in embers:
		var node: Node3D = em["node"]
		var ef := clampf(1.0 - dt / 0.90, 0.0, 1.0)
		node.visible = ef > 0.02
		node.position = Vector3(float(em["vx"]) * bt, 0.35 + float(em["vy"]) * bt * 0.68 - 1.2 * bt * bt, float(em["vz"]) * bt)
		node.scale = Vector3.ONE * ef
