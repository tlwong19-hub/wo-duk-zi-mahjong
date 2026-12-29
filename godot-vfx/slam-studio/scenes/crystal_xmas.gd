extends "res://common/slam_base.gd"

const IMPACT_FRAME := 5

var flake_root: Node3D
var halo_plane: MeshInstance3D
var halo_mat: ShaderMaterial
var impact_root: Node3D
var ring_ice: MeshInstance3D
var ring_ice_mat: StandardMaterial3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial

var shards: Array[Dictionary] = []
var mini_flakes: Array[Dictionary] = []
var dust: Array[Dictionary] = []


func _get_seed() -> int:
	return 20261224


func _build_snowflake(parent: Node3D, scale_f: float, ice_mat: Material, cyan_mat: Material, gold_mat: Material, detailed: bool) -> Node3D:
	var f := Node3D.new()
	f.scale = Vector3.ONE * scale_f
	parent.add_child(f)
	# Faceted sapphire-ice & champagne-gold filigree center gem
	_add_box(f, Vector3.ZERO, Vector3(0.42, 0.42, 0.22), gold_mat, Vector3(0, 0, 45))
	_add_box(f, Vector3.ZERO, Vector3(0.28, 0.28, 0.28), ice_mat, Vector3(45, 45, 0))
	for i in range(6):
		var branch := Node3D.new()
		branch.rotation_degrees = Vector3(0.0, 0.0, float(i) * 60.0)
		f.add_child(branch)
		_add_box(branch, Vector3(0.0, 0.72, 0.0), Vector3(0.14, 1.32, 0.14), ice_mat)
		_add_prism(branch, Vector3(0.0, 1.48, 0.0), Vector3(0.26, 0.34, 0.20), cyan_mat)
		if detailed:
			for side in [-1.0, 1.0]:
				_add_box(branch, Vector3(side * 0.26, 0.86, 0.0), Vector3(0.10, 0.54, 0.12), cyan_mat, Vector3(0.0, 0.0, side * -44.0))
				_add_box(branch, Vector3(side * 0.18, 0.52, 0.0), Vector3(0.08, 0.36, 0.10), gold_mat, Vector3(0.0, 0.0, side * -44.0))
	return f


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 3.05, 9.6), Vector3(0.0, 1.12, 0.0), 39.0)
	key_light.light_color = Color(0.92, 0.97, 1.0)
	key_light.light_energy = 2.0
	rim_light.light_color = Color(0.98, 0.90, 0.72)
	rim_light.light_energy = 1.4

	var glint := OmniLight3D.new()
	glint.position = Vector3(-1.8, 3.8, 4.2)
	glint.light_color = Color("EEF7FF")
	glint.light_energy = 2.4
	glint.omni_range = 12.0
	world_root.add_child(glint)

	var ice_mat := _make_mat(Color("EEF7FF"), 0.08, 0.28, Color("CBEAFF"), 0.58)
	var cyan_mat := _make_mat(Color("AEE0FF"), 0.10, 0.26, Color("7DD3FC"), 0.65)
	var gold_mat := _make_mat(Color("E6C67C"), 0.16, 0.44, Color("FFF1C4"), 0.48)

	# Hero Swarovski cut-crystal snowflake
	flake_root = _build_snowflake(world_root, 0.98, ice_mat, cyan_mat, gold_mat, true)
	halo_mat = _make_radial_glow_mat(Color("AEE0FF"), 1.9, 0.0, true)
	halo_plane = _add_plane(flake_root, Vector3(0.0, 0.0, -0.25), Vector2(4.4, 4.4), halo_mat, Vector3(90.0, 0.0, 0.0))

	# Impact burst props
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.05, 0.25)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("EEF7FF"), 1.75, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.03, 0.0), Vector2(4.2, 3.4), flash_mat)

	ring_ice_mat = _make_mat(Color("EEF7FF"), 0.12, 0.0, Color("AEE0FF"), 1.8, 0.0, true)
	ring_ice = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.90, 0.99, ring_ice_mat, Vector3.ZERO, 6)
	ring_ice.visible = false

	ring_gold_mat = _make_mat(Color("FFF1C4"), 0.14, 0.0, Color("E6C67C"), 1.5, 0.0, true)
	ring_gold = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.62, 0.69, ring_gold_mat, Vector3(0, 30, 0), 32)
	ring_gold.visible = false

	# 14 sharp beveled 3D diamond crystal shards
	for i in range(14):
		var sz := rng.randf_range(0.16, 0.28)
		var sh := _add_prism(impact_root, Vector3.ZERO, Vector3(sz, sz * 1.9, sz * 0.72), cyan_mat if i % 2 == 0 else ice_mat)
		sh.visible = false
		var ang := (float(i) / 14.0) * TAU + rng.randf_range(-0.18, 0.18)
		shards.append({
			"node": sh,
			"vx": cos(ang) * rng.randf_range(2.6, 5.4),
			"vy": rng.randf_range(3.2, 5.8),
			"vz": sin(ang) * rng.randf_range(1.4, 2.8),
			"rot": Vector3(rng.randf_range(-10, 10), rng.randf_range(-10, 10), rng.randf_range(-10, 10)),
		})

	# 8 mini spinning crystal snowflakes
	for i in range(8):
		var mf := _build_snowflake(impact_root, 0.26, ice_mat, cyan_mat, gold_mat, false)
		mf.visible = false
		var ang := (float(i) / 8.0) * TAU + 0.35
		mini_flakes.append({
			"node": mf,
			"vx": cos(ang) * rng.randf_range(2.2, 4.8),
			"vy": rng.randf_range(2.6, 5.4),
			"vz": sin(ang) * rng.randf_range(1.2, 2.6),
			"rot": Vector3(rng.randf_range(-6, 6), rng.randf_range(-8, 8), rng.randf_range(-8, 8)),
		})

	# 16 champagne gold stardust motes
	for i in range(16):
		var dm := _add_sphere(impact_root, Vector3.ZERO, rng.randf_range(0.06, 0.12), gold_mat, Vector3.ONE, 10)
		dm.visible = false
		var ang := (float(i) / 16.0) * TAU + 0.18
		dust.append({
			"node": dm,
			"vx": cos(ang) * rng.randf_range(1.8, 4.6),
			"vy": rng.randf_range(2.2, 5.2),
			"vz": sin(ang) * rng.randf_range(1.2, 2.4),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		flake_root.visible = false
		impact_root.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	flake_root.visible = true

	if idx < IMPACT_FRAME:
		var p := float(idx) / float(IMPACT_FRAME)
		var ep := _ease_in_quad(p)
		flake_root.position = Vector3(0.0, lerpf(2.55, 1.15, ep), 0.25)
		flake_root.rotation_degrees = Vector3(-16.0, 0.0, p * 60.0)
		flake_root.scale = Vector3.ONE * lerpf(0.84, 1.04, p)
		halo_mat.set_shader_parameter("opacity", 0.35 + p * 0.45)
		impact_root.visible = false
		set_shadow(Vector3(0.0, 0.0, 0.25), 0.65 + ep * 0.85, 0.50 + ep * 0.55, 0.08 + ep * 0.30)
		return

	var dt := float(idx - IMPACT_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 30.0) / 10.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == IMPACT_FRAME:
		flake_root.position = Vector3(0.0, 0.92, 0.25)
		flake_root.rotation_degrees = Vector3(-52.0, 0.0, 60.0)
		flake_root.scale = Vector3(1.24, 0.82, 1.20)
		halo_mat.set_shader_parameter("opacity", 0.88)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.55, 1.12, 0.44)
	elif idx <= 19:
		var rp := float(idx - IMPACT_FRAME) / 14.0
		flake_root.position = Vector3(0.0, 0.98 + sin(rp * PI) * 0.36, 0.25)
		flake_root.rotation_degrees = Vector3(lerpf(-46.0, -14.0, _ease_out_cubic(rp)), 0.0, 60.0 + rp * 90.0)
		flake_root.scale = Vector3.ONE * lerpf(1.12, 0.96, _ease_out_cubic(rp))
		halo_mat.set_shader_parameter("opacity", 0.72 * (1.0 - rp * 0.35))
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.4 - rp * 0.25, 1.0 - rp * 0.2, 0.34 - rp * 0.14)
	else:
		var ep := clampf(float(idx - 20) / 19.0, 0.0, 1.0)
		var fsc := maxf(0.01, 0.96 * (1.0 - maxf(0.0, ep - 0.32) / 0.68))
		flake_root.position = Vector3(0.0, 1.12 + ep * 1.45, 0.25)
		flake_root.rotation_degrees = Vector3(-14.0, ep * 45.0, 150.0 + ep * 110.0)
		flake_root.scale = Vector3.ONE * fsc
		halo_mat.set_shader_parameter("opacity", maxf(0.0, 0.45 * (1.0 - ep)))
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.0 * fsc, 0.75 * fsc, maxf(0.0, 0.20 * (1.0 - ep)))
		if ep >= 0.98:
			flake_root.visible = false

	if dt < 0.20:
		var fp := dt / 0.20
		flash_plane.visible = true
		flash_plane.scale = Vector3(0.95 + fp * 1.4, 1.0, 0.78 + fp * 1.1)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.84)
	else:
		flash_plane.visible = false

	if dt < 0.52:
		var wp := dt / 0.52
		var ewp := _ease_out_cubic(wp)
		ring_ice.visible = true
		ring_ice.scale = Vector3(0.9 + ewp * 3.1, 0.25, 0.9 + ewp * 2.4)
		ring_ice.rotation_degrees = Vector3(0.0, wp * 35.0, 0.0)
		ring_ice_mat.albedo_color = Color(0.93, 0.97, 1.0, (1.0 - wp) * 0.92)
		ring_gold.visible = true
		ring_gold.scale = Vector3(0.66 + ewp * 2.4, 0.25, 0.66 + ewp * 1.9)
		ring_gold_mat.albedo_color = Color(1.0, 0.95, 0.77, (1.0 - wp) * 0.90)
	else:
		ring_ice.visible = false
		ring_gold.visible = false

	var bt := dt + 0.09
	for sd in shards:
		var node: Node3D = sd["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(sd["vx"]) * bt, maxf(-0.25, 0.45 + float(sd["vy"]) * bt - 4.5 * bt * bt), float(sd["vz"]) * bt)
		node.rotation = sd["rot"] * bt
		node.scale = Vector3.ONE * tail

	for mf in mini_flakes:
		var node: Node3D = mf["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(mf["vx"]) * bt, maxf(-0.15, 0.55 + float(mf["vy"]) * bt * 0.65 - 2.0 * bt * bt), float(mf["vz"]) * bt)
		node.rotation = mf["rot"] * bt
		node.scale = Vector3.ONE * (0.26 * tail)

	for dm in dust:
		var node: Node3D = dm["node"]
		var df := clampf(1.0 - dt / 0.85, 0.0, 1.0)
		node.visible = df > 0.02
		node.position = Vector3(float(dm["vx"]) * bt, 0.35 + float(dm["vy"]) * bt * 0.6 - 1.4 * bt * bt, float(dm["vz"]) * bt)
		node.scale = Vector3.ONE * df
