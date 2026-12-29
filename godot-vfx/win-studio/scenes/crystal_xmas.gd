extends "res://common/win_base.gd"

var hero_flake: Node3D
var inner_gem: MeshInstance3D
var halo_plane: MeshInstance3D
var halo_mat: ShaderMaterial
var ring_ice: MeshInstance3D
var ring_ice_mat: StandardMaterial3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var mini_flakes: Array[Dictionary] = []
var prisms: Array[Dictionary] = []


func _get_seed() -> int:
	return 20261225


func _build_snowflake(parent: Node3D, scale_f: float, ice_mat: Material, cyan_mat: Material, gold_mat: Material, detailed: bool) -> Node3D:
	var f := Node3D.new()
	f.scale = Vector3.ONE * scale_f
	parent.add_child(f)
	_add_box(f, Vector3.ZERO, Vector3(0.46, 0.46, 0.24), gold_mat, Vector3(0, 0, 45))
	_add_box(f, Vector3.ZERO, Vector3(0.30, 0.30, 0.30), ice_mat, Vector3(45, 45, 0))
	for i in range(6):
		var br := Node3D.new()
		br.rotation_degrees = Vector3(0.0, 0.0, float(i) * 60.0)
		f.add_child(br)
		_add_box(br, Vector3(0.0, 0.72, 0.0), Vector3(0.14, 1.32, 0.14), ice_mat)
		_add_prism(br, Vector3(0.0, 1.50, 0.0), Vector3(0.28, 0.36, 0.20), cyan_mat)
		if detailed:
			for side in [-1.0, 1.0]:
				_add_box(br, Vector3(side * 0.26, 0.88, 0.0), Vector3(0.10, 0.56, 0.12), cyan_mat, Vector3(0.0, 0.0, side * -44.0))
				_add_box(br, Vector3(side * 0.18, 0.54, 0.0), Vector3(0.08, 0.38, 0.10), gold_mat, Vector3(0.0, 0.0, side * -44.0))
	return f


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.0, 9.8), Vector3(0.0, 1.1, 0.0), 39.0)
	key_light.light_color = Color(0.92, 0.97, 1.0)
	key_light.light_energy = 2.1
	rim_light.light_color = Color(1.0, 0.92, 0.72)
	rim_light.light_energy = 1.5
	add_glint_light(Vector3(-1.8, 3.6, 4.4), Color("EEF7FF"), 2.5)

	var ice_mat := _make_mat(Color("EEF7FF"), 0.08, 0.28, Color("CBEAFF"), 0.62)
	var cyan_mat := _make_mat(Color("AEE0FF"), 0.10, 0.26, Color("7DD3FC"), 0.68)
	var gold_mat := _make_mat(Color("E6C67C"), 0.14, 0.44, Color("FFF1C4"), 0.52)
	var sapphire_mat := _make_mat(Color("2563EB"), 0.12, 0.30, Color("60A5FA"), 0.58)

	hero_flake = _build_snowflake(world_root, 1.12, ice_mat, cyan_mat, gold_mat, true)
	hero_flake.position = Vector3(0.0, 1.15, 0.0)
	inner_gem = _add_box(hero_flake, Vector3.ZERO, Vector3(0.56, 0.56, 0.56), sapphire_mat, Vector3(45, 45, 0))

	halo_mat = _make_radial_glow_mat(Color("AEE0FF"), 1.9, 0.0, true)
	halo_plane = _add_plane(hero_flake, Vector3(0.0, 0.0, -0.35), Vector2(4.8, 4.8), halo_mat, Vector3(90.0, 0.0, 0.0))

	ring_ice_mat = _make_mat(Color("EEF7FF"), 0.12, 0.0, Color("AEE0FF"), 1.8, 0.0, true)
	ring_ice = _add_torus(world_root, Vector3(0.0, 1.15, -0.1), 1.45, 1.54, ring_ice_mat, Vector3(90.0, 0.0, 0.0), 6)
	ring_ice.visible = false

	ring_gold_mat = _make_mat(Color("FFF1C4"), 0.14, 0.0, Color("E6C67C"), 1.6, 0.0, true)
	ring_gold = _add_torus(world_root, Vector3(0.0, 1.15, -0.15), 1.05, 1.12, ring_gold_mat, Vector3(72.0, 0.0, 0.0), 32)
	ring_gold.visible = false

	for i in range(8):
		var mf := _build_snowflake(world_root, 0.28, ice_mat, cyan_mat, gold_mat, false)
		mf.visible = false
		mini_flakes.append({
			"node": mf,
			"rad": rng.randf_range(1.9, 2.8),
			"phase": (float(i) / 8.0) * TAU,
			"spd": rng.randf_range(1.1, 1.8),
		})

	for i in range(14):
		var sz := rng.randf_range(0.16, 0.26)
		var pr := _add_prism(world_root, Vector3.ZERO, Vector3(sz, sz * 1.9, sz * 0.72), cyan_mat if i % 2 == 0 else gold_mat)
		pr.visible = false
		prisms.append({
			"node": pr,
			"rad": rng.randf_range(1.6, 2.9),
			"phase": (float(i) / 14.0) * TAU,
			"rot": Vector3(rng.randf_range(-5, 5), rng.randf_range(-6, 6), rng.randf_range(-6, 6)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		hero_flake.visible = false
		ring_ice.visible = false
		ring_gold.visible = false
		for md in mini_flakes:
			var n: Node3D = md["node"]
			n.visible = false
		for pd in prisms:
			var n: Node3D = pd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var t := float(idx) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	hero_flake.visible = true
	inner_gem.rotation_degrees = Vector3(45.0 + t * 90.0, 45.0 + t * 120.0, 0.0)
	set_shadow(Vector3(0.0, 0.0, 0.0), 1.0, 0.7, 0.0)

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		var ep := _ease_out_back(p)
		hero_flake.position = Vector3(0.0, 1.15, 0.0)
		hero_flake.rotation_degrees = Vector3(12.0, sin(p * PI) * 20.0, p * 60.0)
		hero_flake.scale = Vector3.ONE * lerpf(0.28, 1.05, ep)
		halo_mat.set_shader_parameter("opacity", 0.25 + p * 0.55)
		ring_ice.visible = false
		ring_gold.visible = false
		for md in mini_flakes:
			var n: Node3D = md["node"]
			n.visible = false
		for pd in prisms:
			var n: Node3D = pd["node"]
			n.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	hero_flake.position = Vector3(0.0, 1.15 + sin(dt * 3.0) * 0.12, 0.0)
	hero_flake.rotation_degrees = Vector3(sin(dt * 2.2) * 14.0, sin(dt * 1.8) * 18.0, 60.0 + dt * 52.0)
	hero_flake.scale = Vector3.ONE * (1.12 * (0.94 + sin(dt * 4.5) * 0.06) * tail)
	halo_mat.set_shader_parameter("opacity", 0.72 * tail)

	if dt < 0.85:
		var wp := dt / 0.85
		var ewp := _ease_out_cubic(wp)
		ring_ice.visible = true
		ring_ice.scale = Vector3.ONE * (0.75 + ewp * 1.65)
		ring_ice.rotation_degrees = Vector3(72.0, 0.0, wp * 48.0)
		ring_ice_mat.albedo_color = Color(0.93, 0.97, 1.0, (1.0 - wp) * 0.90)
		ring_gold.visible = true
		ring_gold.scale = Vector3.ONE * (0.65 + ewp * 1.45)
		ring_gold.rotation_degrees = Vector3(68.0, -wp * 54.0, 0.0)
		ring_gold_mat.albedo_color = Color(1.0, 0.95, 0.77, (1.0 - wp) * 0.86)
	else:
		ring_ice.visible = false
		ring_gold.visible = false

	var spread := _ease_out_cubic(dt / 0.45)
	for md in mini_flakes:
		var node: Node3D = md["node"]
		node.visible = tail > 0.01
		var ang: float = float(md["phase"]) + dt * float(md["spd"])
		var r: float = float(md["rad"]) * spread
		node.position = Vector3(cos(ang) * r, 1.15 + sin(ang) * r * 0.62, sin(ang * 2.0) * 0.55)
		node.rotation_degrees = Vector3(dt * 60.0, dt * 80.0, dt * 110.0)
		node.scale = Vector3.ONE * (0.28 * tail)

	for pd in prisms:
		var node: Node3D = pd["node"]
		node.visible = tail > 0.01
		var ang: float = float(pd["phase"]) - dt * 1.25
		var r: float = float(pd["rad"]) * spread
		node.position = Vector3(cos(ang) * r, 1.15 + sin(ang) * r * 0.58, cos(ang * 2.0) * 0.65)
		node.rotation = pd["rot"] * (dt + 0.15)
		node.scale = Vector3.ONE * tail
