extends "res://common/win_base.gd"

var core_root: Node3D
var gyro_rings: Array[MeshInstance3D] = []
var plasma_mat: StandardMaterial3D
var ring_cyan: MeshInstance3D
var ring_cyan_mat: StandardMaterial3D
var ring_pink: MeshInstance3D
var ring_pink_mat: StandardMaterial3D
var voxels: Array[Dictionary] = []


func _get_seed() -> int:
	return 2077077


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.0, 9.8), Vector3(0.0, 1.15, 0.0), 39.0)
	key_light.light_color = Color(0.84, 0.96, 1.0)
	key_light.light_energy = 2.0
	rim_light.light_color = Color(1.0, 0.42, 0.85)
	rim_light.light_energy = 1.5
	add_glint_light(Vector3(-1.4, 3.2, 4.4), Color("38BDF8"), 2.4)
	add_glint_light(Vector3(1.6, 1.6, 4.0), Color("F472B6"), 2.1)

	var titanium_mat := _make_mat(Color("CBD5E1"), 0.22, 0.46, Color("38BDF8"), 0.25)
	var cyan_mat := _make_mat(Color("67E8F9"), 0.14, 0.18, Color("06B6D4"), 1.6)
	var magenta_mat := _make_mat(Color("F472B6"), 0.14, 0.18, Color("EC4899"), 1.55)
	var violet_mat := _make_mat(Color("C4B5FD"), 0.16, 0.14, Color("8B5CF6"), 1.25)
	plasma_mat = _make_mat(Color("ECFEFF"), 0.08, 0.0, Color("38BDF8"), 2.2)

	core_root = Node3D.new()
	core_root.position = Vector3(0.0, 1.18, 0.0)
	world_root.add_child(core_root)

	# White-cyan plasma reactor core + titanium octo-frame
	_add_sphere(core_root, Vector3.ZERO, 0.62, plasma_mat, Vector3.ONE, 24)
	_add_box(core_root, Vector3.ZERO, Vector3(1.05, 1.05, 1.05), _make_mat(Color("38BDF8"), 0.15, 0.30, Color("06B6D4"), 0.7, 0.34), Vector3(45, 45, 0))
	for i in range(4):
		var ang := float(i) * 90.0
		var rad := deg_to_rad(ang)
		var px := cos(rad) * 0.96
		var pz := sin(rad) * 0.96
		_add_box(core_root, Vector3(px, 0.0, pz), Vector3(0.18, 1.38, 0.18), titanium_mat, Vector3(0.0, -ang, 0.0))

	# 3 Tilted holographic cyan/magenta/violet gyroscopic rings
	var g1 := _add_torus(core_root, Vector3.ZERO, 1.18, 1.28, cyan_mat, Vector3(22.0, 0.0, 14.0), 36)
	var g2 := _add_torus(core_root, Vector3.ZERO, 1.48, 1.57, magenta_mat, Vector3(-34.0, 20.0, -18.0), 36)
	var g3 := _add_torus(core_root, Vector3.ZERO, 1.76, 1.84, violet_mat, Vector3(58.0, -16.0, 24.0), 36)
	gyro_rings = [g1, g2, g3]

	# Expanding hex-like shockwave rings
	ring_cyan_mat = _make_mat(Color("67E8F9"), 0.12, 0.0, Color("06B6D4"), 1.9, 0.0, true)
	ring_cyan = _add_torus(world_root, Vector3(0.0, 1.18, -0.25), 1.32, 1.44, ring_cyan_mat, Vector3(90.0, 0.0, 0.0), 6)
	ring_cyan.visible = false

	ring_pink_mat = _make_mat(Color("F472B6"), 0.12, 0.0, Color("EC4899"), 1.8, 0.0, true)
	ring_pink = _add_torus(world_root, Vector3(0.0, 1.18, -0.35), 1.12, 1.22, ring_pink_mat, Vector3(90.0, 0.0, 0.0), 6)
	ring_pink.visible = false

	# 24 Shattered 3D voxel data cubes bursting outward
	var vmats := [cyan_mat, magenta_mat, violet_mat, titanium_mat]
	for i in range(24):
		var sz := rng.randf_range(0.14, 0.28)
		var vnode := _add_box(world_root, Vector3.ZERO, Vector3(sz, sz, sz), vmats[i % vmats.size()])
		vnode.visible = false
		var ang := (float(i) / 24.0) * TAU + rng.randf_range(-0.14, 0.14)
		voxels.append({
			"node": vnode,
			"rad": rng.randf_range(1.85, 3.25),
			"phase": ang,
			"elev": rng.randf_range(-0.45, 0.45),
			"rot": Vector3(rng.randf_range(-9, 9), rng.randf_range(-10, 10), rng.randf_range(-9, 9)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		core_root.visible = false
		ring_cyan.visible = false
		ring_pink.visible = false
		for vd in voxels:
			var n: Node3D = vd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var t := float(idx) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	core_root.visible = true
	set_shadow(Vector3.ZERO, 1.0, 0.7, 0.0)
	plasma_mat.emission_energy_multiplier = 1.9 + absf(sin(t * 16.0)) * 1.4

	# Counter-rotating gyroscopic rings
	gyro_rings[0].rotation_degrees = Vector3(22.0 + t * 135.0, t * 190.0, 14.0)
	gyro_rings[1].rotation_degrees = Vector3(-34.0 - t * 115.0, 20.0 - t * 165.0, -18.0)
	gyro_rings[2].rotation_degrees = Vector3(58.0 + t * 88.0, -16.0 + t * 130.0, 24.0 + t * 90.0)

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		core_root.scale = Vector3.ONE * lerpf(0.24, 1.12, _ease_out_back(p))
		ring_cyan.visible = false
		ring_pink.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	core_root.scale = Vector3.ONE * (0.98 * (0.95 + sin(dt * 9.0) * 0.05) * tail)

	if dt < 0.76:
		var wp := dt / 0.76
		var ewp := _ease_out_cubic(wp)
		ring_cyan.visible = true
		ring_cyan.scale = Vector3.ONE * (0.65 + ewp * 1.95)
		ring_cyan.rotation_degrees = Vector3(90.0, dt * 120.0, 0.0)
		ring_cyan_mat.albedo_color = Color(0.40, 0.91, 0.98, (1.0 - wp) * 0.92)
	else:
		ring_cyan.visible = false

	if dt > 0.10 and dt < 0.90:
		var wp2 := (dt - 0.10) / 0.80
		var ewp2 := _ease_out_cubic(wp2)
		ring_pink.visible = true
		ring_pink.scale = Vector3.ONE * (0.62 + ewp2 * 1.80)
		ring_pink.rotation_degrees = Vector3(90.0, -dt * 140.0, 0.0)
		ring_pink_mat.albedo_color = Color(0.96, 0.45, 0.71, (1.0 - wp2) * 0.88)
	else:
		ring_pink.visible = false

	var spread := _ease_out_cubic(dt / 0.36)
	for vd in voxels:
		var node: Node3D = vd["node"]
		node.visible = tail > 0.01
		var ang: float = float(vd["phase"]) + dt * 1.45
		var r: float = float(vd["rad"]) * spread
		node.position = Vector3(
			cos(ang) * r,
			1.18 + sin(ang) * r * 0.68,
			float(vd["elev"]) + cos(ang * 2.0) * 0.38
		)
		node.rotation = vd["rot"] * (dt + 0.12)
		node.scale = Vector3.ONE * tail
