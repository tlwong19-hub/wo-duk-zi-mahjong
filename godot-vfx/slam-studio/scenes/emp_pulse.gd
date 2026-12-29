extends "res://common/slam_base.gd"

const IMPACT_FRAME := 5

var core_root: Node3D
var gyro_a: MeshInstance3D
var gyro_b: MeshInstance3D
var aura_sphere: MeshInstance3D
var impact_root: Node3D
var hex_cyan: MeshInstance3D
var hex_cyan_mat: StandardMaterial3D
var hex_violet: MeshInstance3D
var hex_violet_mat: StandardMaterial3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial

var bolts: Array[Dictionary] = []
var cubes: Array[Dictionary] = []


func _get_seed() -> int:
	return 207705


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 3.05, 9.6), Vector3(0.0, 1.10, 0.0), 39.0)
	key_light.light_color = Color(0.75, 0.96, 1.0)
	key_light.light_energy = 2.0
	rim_light.light_color = Color(0.82, 0.55, 1.0)
	rim_light.light_energy = 1.6

	var titanium := _make_mat(Color("334155"), 0.24, 0.46, Color("0EA5E9"), 0.22)
	var plasma_cyan := _make_mat(Color("22D3EE"), 0.12, 0.10, Color("06B6D4"), 1.95)
	var plasma_violet := _make_mat(Color("C084FC"), 0.14, 0.12, Color("9333EA"), 1.75)
	var white_core := _make_mat(Color("ECFEFF"), 0.08, 0.0, Color("67E8F9"), 2.4, 1.0, true)

	# Cyberpunk EMP gyroscopic core
	core_root = Node3D.new()
	world_root.add_child(core_root)
	_add_sphere(core_root, Vector3.ZERO, 0.56, white_core, Vector3.ONE, 20)
	_add_box(core_root, Vector3.ZERO, Vector3(0.78, 0.78, 0.78), titanium, Vector3(45, 45, 0))
	gyro_a = _add_torus(core_root, Vector3.ZERO, 0.88, 1.00, plasma_cyan, Vector3(28, 0, 18), 28)
	gyro_b = _add_torus(core_root, Vector3.ZERO, 1.08, 1.19, plasma_violet, Vector3(-35, 22, -16), 28)

	var aura_mat := _make_radial_glow_mat(Color("22D3EE"), 2.4, 0.48, false)
	aura_sphere = _add_sphere(core_root, Vector3.ZERO, 1.46, aura_mat, Vector3.ONE, 20)

	# Impact props
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.05, 0.25)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("CFFAFE"), 1.65, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.03, 0.0), Vector2(4.2, 3.4), flash_mat)

	hex_cyan_mat = _make_mat(Color("67E8F9"), 0.12, 0.0, Color("22D3EE"), 2.0, 0.0, true)
	hex_cyan = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.90, 0.99, hex_cyan_mat, Vector3.ZERO, 6)
	hex_cyan.visible = false

	hex_violet_mat = _make_mat(Color("D8B4FE"), 0.14, 0.0, Color("A855F7"), 1.8, 0.0, true)
	hex_violet = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.62, 0.69, hex_violet_mat, Vector3(0, 30, 0), 6)
	hex_violet.visible = false

	# 12 jagged 3D electric arc bars shooting outward
	for i in range(12):
		var ang := (float(i) / 12.0) * TAU
		var bn := _add_box(impact_root, Vector3.ZERO, Vector3(0.09, 0.09, 1.15), plasma_cyan if i % 2 == 0 else plasma_violet, Vector3(0.0, rad_to_deg(ang), 0.0))
		bn.visible = false
		bolts.append({
			"node": bn,
			"ang": ang,
		})

	# 18 glowing floating cyber data cubes
	var c_mats := [plasma_cyan, plasma_violet, white_core]
	for i in range(18):
		var sz := rng.randf_range(0.14, 0.25)
		var cb := _add_box(impact_root, Vector3.ZERO, Vector3(sz, sz, sz), c_mats[i % 3])
		cb.visible = false
		var ang := (float(i) / 18.0) * TAU + rng.randf_range(-0.2, 0.2)
		cubes.append({
			"node": cb,
			"vx": cos(ang) * rng.randf_range(2.2, 5.4),
			"vy": rng.randf_range(2.6, 5.8),
			"vz": sin(ang) * rng.randf_range(1.2, 2.8),
			"rot": Vector3(rng.randf_range(-10, 10), rng.randf_range(-10, 10), rng.randf_range(-10, 10)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		core_root.visible = false
		impact_root.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	core_root.visible = true
	gyro_a.rotation_degrees = Vector3(28.0 + float(idx) * 26.0, float(idx) * 18.0, 18.0)
	gyro_b.rotation_degrees = Vector3(-35.0 - float(idx) * 22.0, 22.0 + float(idx) * 24.0, -16.0)

	if idx < IMPACT_FRAME:
		var p := float(idx) / float(IMPACT_FRAME)
		var ep := _ease_in_quad(p)
		core_root.position = Vector3(0.0, lerpf(2.65, 1.05, ep), 0.25)
		core_root.scale = Vector3.ONE * lerpf(0.84, 1.08, p)
		aura_sphere.scale = Vector3.ONE * (0.95 + p * 0.20)
		impact_root.visible = false
		set_shadow(Vector3(0.0, 0.0, 0.25), 0.65 + ep * 0.85, 0.50 + ep * 0.55, 0.10 + ep * 0.34)
		return

	var dt := float(idx - IMPACT_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 30.0) / 10.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == IMPACT_FRAME:
		core_root.position = Vector3(0.0, 0.85, 0.25)
		core_root.scale = Vector3(1.36, 0.72, 1.30)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.62, 1.15, 0.48)
	elif idx <= 18:
		var rp := float(idx - IMPACT_FRAME) / 13.0
		core_root.position = Vector3(0.0, 0.9 + sin(rp * PI) * 0.35, 0.25)
		core_root.scale = Vector3.ONE * lerpf(1.22, 0.92, _ease_out_cubic(rp))
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.4 - rp * 0.25, 1.0 - rp * 0.2, 0.38 - rp * 0.15)
	else:
		var ep := clampf(float(idx - 19) / 19.0, 0.0, 1.0)
		var fsc := maxf(0.01, 0.92 * (1.0 - ep))
		core_root.position = Vector3(0.0, 1.0 + ep * 0.85, 0.25)
		core_root.scale = Vector3.ONE * fsc
		set_shadow(Vector3(0.0, 0.0, 0.25), fsc, fsc * 0.75, maxf(0.0, 0.20 * (1.0 - ep)))
		if ep >= 0.96:
			core_root.visible = false

	if dt < 0.22:
		var fp := dt / 0.22
		flash_plane.visible = true
		flash_plane.scale = Vector3(1.0 + fp * 1.45, 1.0, 0.8 + fp * 1.15)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.88)
	else:
		flash_plane.visible = false

	if dt < 0.56:
		var wp := dt / 0.56
		var ewp := _ease_out_cubic(wp)
		hex_cyan.visible = true
		hex_cyan.scale = Vector3(0.9 + ewp * 3.1, 0.25, 0.9 + ewp * 2.4)
		hex_cyan.rotation_degrees = Vector3(0.0, wp * 42.0, 0.0)
		hex_cyan_mat.albedo_color = Color(0.40, 0.91, 0.98, (1.0 - wp) * 0.94)
		hex_violet.visible = true
		hex_violet.scale = Vector3(0.66 + ewp * 2.4, 0.25, 0.66 + ewp * 1.9)
		hex_violet.rotation_degrees = Vector3(0.0, 30.0 - wp * 48.0, 0.0)
		hex_violet_mat.albedo_color = Color(0.85, 0.71, 1.0, (1.0 - wp) * 0.90)
	else:
		hex_cyan.visible = false
		hex_violet.visible = false

	var b_fade := clampf(1.0 - maxf(0.0, (dt - 0.16) / 0.36), 0.0, 1.0)
	var b_spread := _ease_out_cubic(dt / 0.22)
	for bd in bolts:
		var node: MeshInstance3D = bd["node"]
		node.visible = b_fade > 0.02
		var ang: float = float(bd["ang"])
		var dist := 0.85 + b_spread * 1.55
		node.position = Vector3(sin(ang) * dist, 0.06, cos(ang) * dist * 0.78)
		node.scale = Vector3(b_fade, 1.0, (0.6 + b_spread * 1.2) * b_fade)

	var bt := dt + 0.09
	for cd in cubes:
		var node: Node3D = cd["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(cd["vx"]) * bt, maxf(-0.2, 0.45 + float(cd["vy"]) * bt - 3.9 * bt * bt), float(cd["vz"]) * bt)
		node.rotation = cd["rot"] * bt
		node.scale = Vector3.ONE * tail
