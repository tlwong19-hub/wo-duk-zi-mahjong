extends "res://common/win_base.gd"

var hero_ingot: Node3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var ring_amber: MeshInstance3D
var ring_amber_mat: StandardMaterial3D
var mini_ingots: Array[Dictionary] = []
var coins: Array[Dictionary] = []


func _get_seed() -> int:
	return 6688168


func _build_ingot(mat: Material, band_mat: Material, scl: float = 1.0) -> Node3D:
	var n := Node3D.new()
	# Imperial boat-shaped gold sycee ingot (wide center belly + flared wings + domed top pearl)
	_add_box(n, Vector3(0.0, -0.10, 0.0), Vector3(1.55, 0.48, 0.86), mat)
	_add_box(n, Vector3(-0.88, 0.14, 0.0), Vector3(0.62, 0.44, 0.72), mat, Vector3(0.0, 0.0, -32.0))
	_add_box(n, Vector3(0.88, 0.14, 0.0), Vector3(0.62, 0.44, 0.72), mat, Vector3(0.0, 0.0, 32.0))
	_add_sphere(n, Vector3(0.0, 0.24, 0.0), 0.46, mat, Vector3(1.12, 0.72, 0.86), 18)
	_add_box(n, Vector3(0.0, -0.02, 0.0), Vector3(0.28, 0.56, 0.90), band_mat)
	n.scale = Vector3.ONE * scl
	return n


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.15, 9.8), Vector3(0.0, 1.12, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.95, 0.78)
	key_light.light_energy = 2.15
	rim_light.light_color = Color(1.0, 0.84, 0.40)
	rim_light.light_energy = 1.45
	add_glint_light(Vector3(-1.8, 3.6, 4.6), Color("FFF3B0"), 2.6)
	add_glint_light(Vector3(1.6, 2.0, 4.2), Color("FACC15"), 2.1)

	var gold_mat := _make_mat(Color("FACC15"), 0.16, 0.42, Color("F59E0B"), 0.58)
	var gold_bright := _make_mat(Color("FEF08A"), 0.14, 0.38, Color("FACC15"), 0.65)
	var red_band := _make_mat(Color("DC2626"), 0.22, 0.16, Color("EF4444"), 0.42)

	hero_ingot = _build_ingot(gold_mat, red_band, 1.18)
	hero_ingot.position = Vector3(0.0, 1.18, 0.0)
	world_root.add_child(hero_ingot)

	ring_gold_mat = _make_mat(Color("FDE047"), 0.12, 0.0, Color("FACC15"), 1.65, 0.0, true)
	ring_gold = _add_torus(world_root, Vector3(0.0, 1.18, -0.25), 1.38, 1.52, ring_gold_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_gold.visible = false

	ring_amber_mat = _make_mat(Color("F59E0B"), 0.14, 0.0, Color("FBBF24"), 1.50, 0.0, true)
	ring_amber = _add_torus(world_root, Vector3(0.0, 1.18, -0.35), 1.16, 1.28, ring_amber_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_amber.visible = false

	# 16 tumbling 3D mini gold ingots
	for i in range(16):
		var mi := _build_ingot(gold_bright if i % 2 == 0 else gold_mat, red_band, 0.22)
		mi.visible = false
		world_root.add_child(mi)
		var ang := (float(i) / 16.0) * TAU + rng.randf_range(-0.15, 0.15)
		mini_ingots.append({
			"node": mi,
			"vx": cos(ang) * rng.randf_range(2.2, 4.4),
			"vy": rng.randf_range(2.2, 4.8),
			"vz": sin(ang) * rng.randf_range(0.8, 1.8),
			"rot": Vector3(rng.randf_range(-7, 7), rng.randf_range(-9, 9), rng.randf_range(-7, 7)),
		})

	# 24 spinning metallic gold coins
	for i in range(24):
		var cn := _add_cyl(world_root, Vector3.ZERO, 0.20, 0.20, 0.052, gold_bright if i % 2 == 0 else gold_mat, Vector3(90, 0, 0), 14)
		cn.visible = false
		var ang := (float(i) / 24.0) * TAU + 0.18
		coins.append({
			"node": cn,
			"vx": cos(ang) * rng.randf_range(2.5, 5.2),
			"vy": rng.randf_range(2.4, 5.5),
			"vz": sin(ang) * rng.randf_range(1.0, 2.2),
			"rot": Vector3(rng.randf_range(-10, 10), rng.randf_range(-12, 12), rng.randf_range(-10, 10)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		hero_ingot.visible = false
		ring_gold.visible = false
		ring_amber.visible = false
		for md in mini_ingots:
			var n: Node3D = md["node"]
			n.visible = false
		for cd in coins:
			var n: Node3D = cd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	hero_ingot.visible = true
	set_shadow(Vector3.ZERO, 1.1, 0.7, 0.0)

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		hero_ingot.position = Vector3(0.0, lerpf(1.75, 1.18, _ease_in_quad(p)), 0.0)
		hero_ingot.scale = Vector3.ONE * lerpf(0.58, 1.24, _ease_out_back(p))
		hero_ingot.rotation_degrees = Vector3(14.0, sin(p * PI) * 28.0, 0.0)
		ring_gold.visible = false
		ring_amber.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	hero_ingot.position = Vector3(0.0, 1.18 + sin(dt * 4.2) * 0.12, 0.0)
	hero_ingot.scale = Vector3.ONE * ((1.14 + sin(dt * 9.0) * 0.06) * tail)
	hero_ingot.rotation_degrees = Vector3(10.0 + sin(dt * 3.0) * 8.0, dt * 65.0, sin(dt * 2.5) * 6.0)

	if dt < 0.85:
		var wp := dt / 0.85
		ring_gold.visible = true
		ring_gold.scale = Vector3.ONE * (0.72 + _ease_out_cubic(wp) * 1.80)
		ring_gold_mat.albedo_color = Color(0.99, 0.88, 0.28, (1.0 - wp) * 0.92)
	else:
		ring_gold.visible = false

	if dt > 0.12 and dt < 0.98:
		var wp2 := (dt - 0.12) / 0.86
		ring_amber.visible = true
		ring_amber.scale = Vector3.ONE * (0.65 + _ease_out_cubic(wp2) * 1.70)
		ring_amber_mat.albedo_color = Color(0.96, 0.62, 0.04, (1.0 - wp2) * 0.85)
	else:
		ring_amber.visible = false

	for md in mini_ingots:
		var node: Node3D = md["node"]
		node.visible = tail > 0.01
		var x: float = float(md["vx"]) * dt
		var y: float = 1.18 + float(md["vy"]) * dt - 4.4 * dt * dt
		var z: float = float(md["vz"]) * dt
		node.position = Vector3(clampf(x, -3.5, 3.5), clampf(y, 0.12, 2.55), z)
		node.rotation = md["rot"] * (dt + 0.15)
		node.scale = Vector3.ONE * (0.22 * tail)

	for cd in coins:
		var node: Node3D = cd["node"]
		node.visible = tail > 0.01
		var x: float = float(cd["vx"]) * dt
		var y: float = 1.18 + float(cd["vy"]) * dt - 4.8 * dt * dt
		var z: float = float(cd["vz"]) * dt
		node.position = Vector3(clampf(x, -3.6, 3.6), clampf(y, 0.10, 2.60), z)
		node.rotation = cd["rot"] * (dt + 0.15)
		node.scale = Vector3.ONE * tail
