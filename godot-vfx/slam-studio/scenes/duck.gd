extends "res://common/slam_base.gd"

const IMPACT_FRAME := 5

var duck_root: Node3D
var lower_bill: Node3D
var left_wing: Node3D
var right_wing: Node3D
var impact_root: Node3D
var ring_yellow: MeshInstance3D
var ring_yellow_mat: StandardMaterial3D
var ring_sky: MeshInstance3D
var ring_sky_mat: StandardMaterial3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial

var mini_ducks: Array[Dictionary] = []
var bubbles: Array[Dictionary] = []


func _get_seed() -> int:
	return 777003


func _build_duck_mesh(parent: Node3D, scale_factor: float, is_hero: bool) -> Dictionary:
	var holder := Node3D.new()
	holder.scale = Vector3.ONE * scale_factor
	parent.add_child(holder)

	var vinyl_yellow := _make_mat(Color("FFD41C"), 0.13, 0.04, Color("FFC800"), 0.10)
	var wing_yellow := _make_mat(Color("FFBF00"), 0.15, 0.04)
	var bill_orange := _make_mat(Color("FF6B1A"), 0.16, 0.03)
	var mouth_red := _make_mat(Color("B91C1C"), 0.35, 0.0)
	var eye_black := _make_mat(Color("0E0B10"), 0.06, 0.25)
	var white_gloss := _make_mat(Color("FFFFFF"), 0.10, 0.0, Color("FFFFFF"), 0.40)

	# Plump glossy bath-toy torso facing -X
	_add_sphere(holder, Vector3(0.08, 0.72, 0.0), 0.76, vinyl_yellow, Vector3(1.18, 0.90, 0.96), 26 if is_hero else 16)
	# Cute upturned tail
	var tail := _add_prism(holder, Vector3(0.95, 0.98, 0.0), Vector3(0.46, 0.48, 0.46), vinyl_yellow, Vector3(0.0, 0.0, -34.0))
	tail.scale = Vector3(0.9, 1.0, 0.85)
	# Head + cute top tuft
	var head := Node3D.new()
	head.position = Vector3(-0.46, 1.56, 0.0)
	holder.add_child(head)
	_add_sphere(head, Vector3.ZERO, 0.56, vinyl_yellow, Vector3(1.06, 1.02, 0.98), 26 if is_hero else 16)
	_add_sphere(head, Vector3(0.05, 0.58, 0.0), 0.14, vinyl_yellow, Vector3(1.2, 1.5, 0.75), 12)

	# Upper bill + articulated lower bill (wide open screaming!)
	_add_sphere(head, Vector3(-0.62, -0.02, 0.0), 0.28, bill_orange, Vector3(1.26, 0.42, 1.15), 18 if is_hero else 12)
	var lb := Node3D.new()
	lb.position = Vector3(-0.44, -0.14, 0.0)
	head.add_child(lb)
	_add_sphere(lb, Vector3(-0.20, -0.05, 0.0), 0.26, bill_orange, Vector3(1.18, 0.36, 1.08), 16 if is_hero else 12)
	if is_hero:
		_add_sphere(head, Vector3(-0.48, -0.10, 0.0), 0.19, mouth_red, Vector3(0.9, 0.65, 0.9), 12)

	# Glossy cartoon eyes + bright catchlights
	for side in [-1.0, 1.0]:
		_add_sphere(head, Vector3(-0.34, 0.19, side * 0.35), 0.125, eye_black, Vector3(0.9, 1.12, 0.72), 14 if is_hero else 10)
		_add_sphere(head, Vector3(-0.41, 0.24, side * 0.40), 0.044, white_gloss, Vector3.ONE, 10)
		if is_hero:
			# Comedic rosy cheeks
			_add_sphere(head, Vector3(-0.24, -0.04, side * 0.46), 0.10, _make_mat(Color("FF7D8E"), 0.32, 0.0, Color.BLACK, 0.0, 0.75), Vector3(0.8, 0.62, 0.75), 10)

	# Flapping side wings
	var lw := Node3D.new()
	lw.position = Vector3(0.08, 0.88, -0.68)
	holder.add_child(lw)
	_add_sphere(lw, Vector3(0.06, -0.04, -0.12), 0.42, wing_yellow, Vector3(1.22, 0.72, 0.42), 16 if is_hero else 10)

	var rw := Node3D.new()
	rw.position = Vector3(0.08, 0.88, 0.68)
	holder.add_child(rw)
	_add_sphere(rw, Vector3(0.06, -0.04, 0.12), 0.42, wing_yellow, Vector3(1.22, 0.72, 0.42), 16 if is_hero else 10)

	return {"root": holder, "lower_bill": lb, "left_wing": lw, "right_wing": rw}


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.95, 9.6), Vector3(0.0, 1.10, 0.0), 39.0)

	var built := _build_duck_mesh(world_root, 1.05, true)
	duck_root = built["root"]
	lower_bill = built["lower_bill"]
	left_wing = built["left_wing"]
	right_wing = built["right_wing"]

	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.05, 0.25)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("FFF8B0"), 1.75, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.03, 0.0), Vector2(3.8, 3.0), flash_mat)

	ring_yellow_mat = _make_mat(Color("FFE135"), 0.15, 0.0, Color("FFD41C"), 1.4, 0.0, true)
	ring_yellow = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.88, 0.98, ring_yellow_mat, Vector3.ZERO, 32)
	ring_yellow.visible = false

	ring_sky_mat = _make_mat(Color("BAE6FD"), 0.15, 0.0, Color("38BDF8"), 1.2, 0.0, true)
	ring_sky = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.60, 0.68, ring_sky_mat, Vector3.ZERO, 32)
	ring_sky.visible = false

	# 6 Miniature 3D rubber ducklings bursting outward!
	for i in range(6):
		var md := _build_duck_mesh(impact_root, 0.28, false)
		var mroot: Node3D = md["root"]
		mroot.visible = false
		var ang := (float(i) / 6.0) * TAU + 0.35
		mini_ducks.append({
			"node": mroot,
			"vx": cos(ang) * rng.randf_range(2.8, 4.9),
			"vy": rng.randf_range(3.6, 5.8),
			"vz": sin(ang) * rng.randf_range(1.4, 2.8),
			"spin": Vector3(rng.randf_range(-6, 6), rng.randf_range(-9, 9), rng.randf_range(-7, 7)),
		})

	# 18 Iridescent translucent pastel soap bubbles
	var bubble_cols := [Color("BAE6FD"), Color("FBCFE8"), Color("DDD6FE"), Color("FEF08A"), Color("BBF7D0")]
	for i in range(18):
		var bm := _make_mat(bubble_cols[i % bubble_cols.size()], 0.04, 0.25, bubble_cols[i % bubble_cols.size()], 0.38, 0.52)
		var br := rng.randf_range(0.14, 0.28)
		var bn := _add_sphere(impact_root, Vector3.ZERO, br, bm, Vector3.ONE, 14)
		bn.visible = false
		var ang := (float(i) / 18.0) * TAU + rng.randf_range(-0.2, 0.2)
		bubbles.append({
			"node": bn,
			"vx": cos(ang) * rng.randf_range(1.8, 5.2),
			"vy": rng.randf_range(2.2, 5.6),
			"vz": sin(ang) * rng.randf_range(1.2, 2.8),
			"phase": rng.randf() * TAU,
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		duck_root.visible = false
		impact_root.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	duck_root.visible = true

	if idx < IMPACT_FRAME:
		var p := float(idx) / float(IMPACT_FRAME)
		var ep := _ease_in_quad(p)
		duck_root.position = Vector3(2.4, 2.65, -0.7).lerp(Vector3(0.0, 0.14, 0.25), ep)
		duck_root.rotation_degrees = Vector3(4.0, 30.0, lerpf(16.0, 24.0, ep))
		duck_root.scale = Vector3(0.95, 1.12, 0.95)
		lower_bill.rotation_degrees = Vector3(0.0, 0.0, 12.0 + p * 18.0)
		var flap := sin(float(idx) * 2.2) * 32.0
		left_wing.rotation_degrees = Vector3(28.0 + flap, 0.0, 0.0)
		right_wing.rotation_degrees = Vector3(-28.0 - flap, 0.0, 0.0)
		impact_root.visible = false
		set_shadow(Vector3(duck_root.position.x, 0.0, 0.25), 0.65 + ep * 0.75, 0.50 + ep * 0.55, 0.08 + ep * 0.34)
		return

	var dt := float(idx - IMPACT_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 30.0) / 10.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == IMPACT_FRAME:
		duck_root.position = Vector3(0.0, 0.0, 0.25)
		duck_root.rotation_degrees = Vector3(0.0, 28.0, 6.0)
		duck_root.scale = Vector3(1.48, 0.48, 1.42)
		lower_bill.rotation_degrees = Vector3(0.0, 0.0, 44.0)
		left_wing.rotation_degrees = Vector3(48.0, 0.0, 0.0)
		right_wing.rotation_degrees = Vector3(-48.0, 0.0, 0.0)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.55, 1.22, 0.48)
	elif idx <= 17:
		# Hilarious rubbery boing-boing stretch & wobble!
		var rp := float(idx - IMPACT_FRAME) / 12.0
		var wobble := sin(rp * PI * 3.0) * (1.0 - rp)
		var hop := sin(rp * PI) * 0.46
		duck_root.position = Vector3(-0.18 * rp, hop, 0.25)
		duck_root.rotation_degrees = Vector3(0.0, 28.0 - rp * 8.0, wobble * 16.0)
		var sy := 1.0 + wobble * 0.42
		var sxz := 1.0 / sqrt(maxf(sy, 0.55))
		duck_root.scale = Vector3(sxz, sy, sxz) * 1.05
		lower_bill.rotation_degrees = Vector3(0.0, 0.0, 22.0 + absf(sin(rp * PI * 4.0)) * 28.0)
		left_wing.rotation_degrees = Vector3(36.0 + wobble * 36.0, 0.0, 0.0)
		right_wing.rotation_degrees = Vector3(-36.0 - wobble * 36.0, 0.0, 0.0)
		set_shadow(Vector3(duck_root.position.x, 0.0, 0.25), 1.35 - hop * 0.4, 1.05 - hop * 0.3, 0.38 - rp * 0.14)
	else:
		var ep := clampf(float(idx - 18) / 21.0, 0.0, 1.0)
		var fsc := maxf(0.01, 1.0 - maxf(0.0, ep - 0.65) / 0.35)
		duck_root.position = Vector3(-0.18, 0.08, 0.25).lerp(Vector3(-5.9, 1.95, 0.75), ep)
		duck_root.position.y += sin(ep * PI) * 0.85
		duck_root.rotation_degrees = Vector3(0.0, 20.0 - ep * 14.0, -14.0 - ep * 18.0)
		duck_root.scale = Vector3.ONE * (1.05 * fsc)
		lower_bill.rotation_degrees = Vector3(0.0, 0.0, 20.0)
		var fl := sin(ep * 18.0) * 38.0
		left_wing.rotation_degrees = Vector3(24.0 + fl, 0.0, 0.0)
		right_wing.rotation_degrees = Vector3(-24.0 - fl, 0.0, 0.0)
		set_shadow(Vector3(duck_root.position.x, 0.0, 0.25), 0.9 * fsc, 0.7 * fsc, maxf(0.0, 0.22 * (1.0 - ep * 1.7)))
		if ep >= 0.98:
			duck_root.visible = false

	# Flash & twin rings
	if dt < 0.18:
		var fp := dt / 0.18
		flash_plane.visible = true
		flash_plane.scale = Vector3(0.95 + fp * 1.35, 1.0, 0.78 + fp * 1.1)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.82)
	else:
		flash_plane.visible = false

	if dt < 0.48:
		var wp := dt / 0.48
		var ewp := _ease_out_cubic(wp)
		ring_yellow.visible = true
		ring_yellow.scale = Vector3(0.88 + ewp * 3.1, 0.25, 0.88 + ewp * 2.4)
		ring_yellow_mat.albedo_color = Color(1.0, 0.88, 0.21, (1.0 - wp) * 0.90)
		ring_sky.visible = true
		ring_sky.scale = Vector3(0.66 + ewp * 2.4, 0.25, 0.66 + ewp * 1.9)
		ring_sky_mat.albedo_color = Color(0.73, 0.90, 0.99, (1.0 - wp) * 0.90)
	else:
		ring_yellow.visible = false
		ring_sky.visible = false

	var bt := dt + 0.14
	for md in mini_ducks:
		var node: Node3D = md["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(md["vx"]) * bt, maxf(-0.2, 0.45 + float(md["vy"]) * bt - 4.9 * bt * bt), float(md["vz"]) * bt)
		node.rotation = md["spin"] * bt
		node.scale = Vector3.ONE * (0.26 * tail)

	for bd in bubbles:
		var node: Node3D = bd["node"]
		var bf := clampf(1.0 - maxf(0.0, (dt - 0.50) / 0.62), 0.0, 1.0)
		node.visible = bf > 0.02
		var wobble_x := sin(dt * 7.0 + float(bd["phase"])) * 0.22
		node.position = Vector3(float(bd["vx"]) * bt + wobble_x, 0.35 + float(bd["vy"]) * bt * 0.62 - 1.6 * bt * bt, float(bd["vz"]) * bt)
		node.scale = Vector3.ONE * bf
