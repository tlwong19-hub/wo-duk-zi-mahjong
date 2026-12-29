extends "res://common/win_base.gd"

var cat_root: Node3D
var waving_paw: Node3D
var halo_plane: MeshInstance3D
var halo_mat: ShaderMaterial
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var ring_red: MeshInstance3D
var ring_red_mat: StandardMaterial3D
var impact_root: Node3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial

var ingots: Array[Dictionary] = []
var coins: Array[Dictionary] = []


func _get_seed() -> int:
	return 888168


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.35, 9.6), Vector3(0.0, 1.15, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.94, 0.78)
	key_light.light_energy = 2.1
	rim_light.light_color = Color(1.0, 0.85, 0.45)
	rim_light.light_energy = 1.4
	add_glint_light(Vector3(-1.8, 3.6, 4.4), Color("FFF3B0"), 2.8)

	var gold_main := _make_mat(Color("FFC933"), 0.16, 0.42, Color("F59E0B"), 0.46)
	var gold_bright := _make_mat(Color("FFF18E"), 0.12, 0.45, Color("FDE047"), 0.68)
	var red_mat := _make_mat(Color("DC2626"), 0.24, 0.10, Color("EF4444"), 0.18)
	var eye_mat := _make_mat(Color("18181B"), 0.08, 0.25)
	var blush_mat := _make_mat(Color("FB7185"), 0.35, 0.0)
	var white_mat := _make_mat(Color("FFFFFF"), 0.20, 0.0, Color("FFFFFF"), 0.3)

	cat_root = Node3D.new()
	world_root.add_child(cat_root)

	halo_mat = _make_radial_glow_mat(Color("FFD859"), 1.85, 0.0, true)
	halo_plane = _add_plane(cat_root, Vector3(0.0, 1.35, -0.85), Vector2(4.6, 4.6), halo_mat, Vector3(90.0, 0.0, 0.0))

	# Plump sitting golden body & red cushion
	_add_cyl(cat_root, Vector3(0.0, 0.12, 0.0), 1.18, 1.24, 0.24, red_mat, Vector3.ZERO, 28)
	_add_torus(cat_root, Vector3(0.0, 0.22, 0.0), 1.02, 1.16, gold_bright, Vector3.ZERO, 28)
	_add_sphere(cat_root, Vector3(0.0, 0.92, 0.0), 0.92, gold_main, Vector3(1.06, 0.98, 0.92), 28)
	# Golden Koban coin plaque on belly
	_add_cyl(cat_root, Vector3(0.0, 0.90, 0.80), 0.36, 0.36, 0.08, gold_bright, Vector3(90.0, 0.0, 0.0), 20)
	_add_box(cat_root, Vector3(0.0, 0.90, 0.85), Vector3(0.32, 0.10, 0.04), red_mat)
	_add_box(cat_root, Vector3(0.0, 0.90, 0.85), Vector3(0.10, 0.32, 0.04), red_mat)

	# Red collar & gleaming gold bell
	_add_torus(cat_root, Vector3(0.0, 1.56, 0.04), 0.56, 0.69, red_mat, Vector3.ZERO, 28)
	_add_sphere(cat_root, Vector3(0.0, 1.44, 0.72), 0.18, gold_bright, Vector3.ONE, 16)

	# Cute round head + triangular ears with crimson inner ears
	var head := Node3D.new()
	head.position = Vector3(0.0, 2.02, 0.04)
	cat_root.add_child(head)
	_add_sphere(head, Vector3.ZERO, 0.76, gold_main, Vector3(1.10, 0.96, 0.96), 28)
	for side in [-1.0, 1.0]:
		var ear := _add_prism(head, Vector3(side * 0.52, 0.66, 0.0), Vector3(0.46, 0.56, 0.28), gold_main, Vector3(0.0, 0.0, side * -18.0))
		ear.scale = Vector3(1.0, 1.0, 0.85)
		_add_prism(head, Vector3(side * 0.52, 0.63, 0.11), Vector3(0.26, 0.34, 0.10), red_mat, Vector3(0.0, 0.0, side * -18.0))
		# Happy crescent winking eyes + rosy cheeks
		_add_sphere(head, Vector3(side * 0.28, 0.08, 0.66), 0.11, eye_mat, Vector3(1.25, 0.72, 0.55), 14)
		_add_sphere(head, Vector3(side * 0.31, 0.11, 0.70), 0.032, white_mat, Vector3.ONE, 10)
		_add_sphere(head, Vector3(side * 0.44, -0.10, 0.60), 0.11, blush_mat, Vector3(1.0, 0.68, 0.45), 12)
		# Golden whiskers
		_add_box(head, Vector3(side * 0.62, -0.04, 0.50), Vector3(0.32, 0.032, 0.032), eye_mat, Vector3(0.0, side * -18.0, side * 12.0))
		_add_box(head, Vector3(side * 0.62, -0.16, 0.50), Vector3(0.32, 0.032, 0.032), eye_mat, Vector3(0.0, side * -18.0, side * -10.0))
	# Cute nose & smiling mouth
	_add_sphere(head, Vector3(0.0, -0.06, 0.73), 0.065, red_mat, Vector3(1.2, 0.85, 0.85), 12)
	_add_torus(head, Vector3(0.0, -0.18, 0.68), 0.09, 0.125, eye_mat, Vector3(90.0, 0.0, 0.0), 16)

	# Resting right paw + waving raised left paw!
	_add_capsule(cat_root, Vector3(0.76, 1.02, 0.36), 0.22, 0.68, gold_main, Vector3(24.0, 0.0, -28.0))
	waving_paw = Node3D.new()
	waving_paw.position = Vector3(-0.78, 1.48, 0.22)
	cat_root.add_child(waving_paw)
	_add_capsule(waving_paw, Vector3(-0.14, 0.38, 0.12), 0.22, 0.76, gold_main, Vector3(16.0, 0.0, 14.0))
	_add_sphere(waving_paw, Vector3(-0.22, 0.76, 0.20), 0.24, gold_bright, Vector3(1.0, 0.92, 0.85), 16)

	# Impact & fountaining wealth props
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.05, 0.2)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("FFF5BF"), 1.65, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.04, 0.0), Vector2(4.4, 3.4), flash_mat)

	ring_gold_mat = _make_mat(Color("FFE67A"), 0.14, 0.0, Color("FACC15"), 1.6, 0.0, true)
	ring_gold = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.92, 1.02, ring_gold_mat, Vector3.ZERO, 32)
	ring_gold.visible = false

	ring_red_mat = _make_mat(Color("FB7185"), 0.16, 0.0, Color("DC2626"), 1.4, 0.0, true)
	ring_red = _add_torus(impact_root, Vector3(0.0, 0.10, 0.0), 0.65, 0.72, ring_red_mat, Vector3.ZERO, 32)
	ring_red.visible = false

	# 16 tumbling 3D gold ingots (元寶)
	for i in range(16):
		var ig := Node3D.new()
		_add_box(ig, Vector3.ZERO, Vector3(0.46, 0.18, 0.24), gold_main)
		_add_sphere(ig, Vector3(0.0, 0.12, 0.0), 0.13, gold_bright, Vector3(1.1, 0.82, 0.9), 12)
		_add_box(ig, Vector3(-0.22, 0.09, 0.0), Vector3(0.14, 0.14, 0.24), gold_bright, Vector3(0, 0, -28))
		_add_box(ig, Vector3(0.22, 0.09, 0.0), Vector3(0.14, 0.14, 0.24), gold_bright, Vector3(0, 0, 28))
		ig.visible = false
		impact_root.add_child(ig)
		var ang := (float(i) / 16.0) * TAU + rng.randf_range(-0.18, 0.18)
		ingots.append({
			"node": ig,
			"vx": cos(ang) * rng.randf_range(2.0, 4.4),
			"vy": rng.randf_range(3.6, 5.8),
			"vz": sin(ang) * rng.randf_range(1.2, 2.4),
			"rot": Vector3(rng.randf_range(-7, 7), rng.randf_range(-9, 9), rng.randf_range(-7, 7)),
		})

	# 18 spinning metallic gold coins
	for i in range(18):
		var cn := _add_cyl(impact_root, Vector3.ZERO, 0.20, 0.20, 0.05, gold_bright, Vector3(90, 0, 0), 16)
		cn.visible = false
		var ang := (float(i) / 18.0) * TAU + 0.25
		coins.append({
			"node": cn,
			"vx": cos(ang) * rng.randf_range(2.4, 5.2),
			"vy": rng.randf_range(2.8, 5.6),
			"vz": sin(ang) * rng.randf_range(1.4, 2.6),
			"rot": Vector3(rng.randf_range(-10, 10), rng.randf_range(-12, 12), rng.randf_range(-10, 10)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		cat_root.visible = false
		impact_root.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	cat_root.visible = true

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		var ep := _ease_in_quad(p)
		cat_root.position = Vector3(0.0, lerpf(1.55, 0.08, ep), 0.1)
		cat_root.rotation_degrees = Vector3(0.0, sin(p * PI) * 14.0, 0.0)
		cat_root.scale = Vector3.ONE * lerpf(0.75, 1.02, p)
		waving_paw.rotation_degrees = Vector3(0.0, 0.0, 0.0)
		halo_mat.set_shader_parameter("opacity", 0.32 + p * 0.42)
		impact_root.visible = false
		set_shadow(Vector3(0.0, 0.0, 0.1), 0.65 + ep * 0.78, 0.45 + ep * 0.55, 0.10 + ep * 0.36)
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == CLIMAX_FRAME:
		cat_root.position = Vector3(0.0, -0.02, 0.1)
		cat_root.scale = Vector3(1.22, 0.78, 1.18)
		halo_mat.set_shader_parameter("opacity", 0.92)
		set_shadow(Vector3(0.0, 0.0, 0.1), 1.55, 1.12, 0.48)
	elif idx <= 40:
		var bob := sin(dt * 8.5) * 0.08
		cat_root.position = Vector3(0.0, 0.04 + maxf(0.0, bob), 0.1)
		cat_root.rotation_degrees = Vector3(0.0, sin(dt * 3.0) * 12.0, sin(dt * 6.0) * 3.5)
		var sc := 1.0 + sin(dt * 8.5) * 0.03
		cat_root.scale = Vector3(sc, 1.0, sc)
		waving_paw.rotation_degrees = Vector3(sin(dt * 15.0) * 32.0, 0.0, sin(dt * 15.0) * 14.0)
		halo_mat.set_shader_parameter("opacity", 0.65 + sin(dt * 6.0) * 0.15)
		set_shadow(Vector3(0.0, 0.0, 0.1), 1.38, 1.0, 0.40)
	else:
		var ep := clampf(float(idx - 41) / 6.0, 0.0, 1.0)
		var fsc := maxf(0.01, 1.0 - ep)
		cat_root.position = Vector3(0.0, 0.1 + ep * 0.65, 0.1)
		cat_root.scale = Vector3.ONE * fsc
		halo_mat.set_shader_parameter("opacity", maxf(0.0, 0.55 * fsc))
		set_shadow(Vector3(0.0, 0.0, 0.1), 1.2 * fsc, 0.9 * fsc, 0.30 * fsc)

	if dt < 0.25:
		var fp := dt / 0.25
		flash_plane.visible = true
		flash_plane.scale = Vector3(1.0 + fp * 1.4, 1.0, 0.8 + fp * 1.1)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.85)
	else:
		flash_plane.visible = false

	if dt < 0.68:
		var wp := dt / 0.68
		var ewp := _ease_out_cubic(wp)
		ring_gold.visible = true
		ring_gold.scale = Vector3(0.9 + ewp * 3.1, 0.25, 0.9 + ewp * 2.4)
		ring_gold_mat.albedo_color = Color(1.0, 0.90, 0.42, (1.0 - wp) * 0.92)
		ring_red.visible = true
		ring_red.scale = Vector3(0.66 + ewp * 2.4, 0.25, 0.66 + ewp * 1.9)
		ring_red_mat.albedo_color = Color(0.98, 0.35, 0.45, (1.0 - wp) * 0.85)
	else:
		ring_gold.visible = false
		ring_red.visible = false

	# Looping orbit + fountain wealth burst
	for i in range(ingots.size()):
		var gd: Dictionary = ingots[i]
		var node: Node3D = gd["node"]
		node.visible = tail > 0.01
		var ang := (float(i) / float(ingots.size())) * TAU + dt * 1.35
		var rad := 1.65 + sin(dt * 3.2 + float(i)) * 0.35
		var y := 0.85 + sin(dt * 2.4 + float(i) * 0.8) * 0.95 + (dt * 0.22 if dt < 0.5 else 0.11)
		node.position = Vector3(cos(ang) * rad, maxf(0.15, y), sin(ang) * rad * 0.68)
		node.rotation = gd["rot"] * (dt + 0.2)
		node.scale = Vector3.ONE * tail

	for i in range(coins.size()):
		var cd: Dictionary = coins[i]
		var node: Node3D = cd["node"]
		node.visible = tail > 0.01
		var ang := (float(i) / float(coins.size())) * TAU - dt * 1.85
		var rad := 2.05 + cos(dt * 2.6 + float(i)) * 0.42
		var y := 1.15 + sin(dt * 3.4 + float(i) * 1.1) * 1.05
		node.position = Vector3(cos(ang) * rad, maxf(0.15, y), sin(ang) * rad * 0.72)
		node.rotation = cd["rot"] * (dt + 0.2)
		node.scale = Vector3.ONE * tail
