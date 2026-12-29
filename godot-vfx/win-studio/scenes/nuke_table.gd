extends "res://common/win_base.gd"

var cloud_root: Node3D
var cap_group: Node3D
var stem_mesh: MeshInstance3D
var mach_ring: MeshInstance3D
var mach_mat: StandardMaterial3D
var core_mat: StandardMaterial3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var ring_red: MeshInstance3D
var ring_red_mat: StandardMaterial3D
var debris: Array[Dictionary] = []


func _get_seed() -> int:
	return 1945086


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.15, 10.0), Vector3(0.0, 1.15, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.88, 0.65)
	key_light.light_energy = 2.15
	rim_light.light_color = Color(1.0, 0.42, 0.20)
	rim_light.light_energy = 1.5
	add_glint_light(Vector3(0.0, 2.2, 4.2), Color("FEF08A"), 2.8)
	add_glint_light(Vector3(-1.8, 1.6, 3.8), Color("F97316"), 2.2)

	core_mat = _make_mat(Color("FFFBEB"), 0.14, 0.0, Color("FACC15"), 1.65)
	var orange_mat := _make_mat(Color("FB923C"), 0.34, 0.0, Color("EA580C"), 1.05)
	var red_mat := _make_mat(Color("EF4444"), 0.42, 0.0, Color("DC2626"), 0.72)
	var smoke_amber := _make_mat(Color("D97706"), 0.56, 0.0, Color("B45309"), 0.40)
	var emerald_shard := _make_mat(Color("059669"), 0.36, 0.12, Color("047857"), 0.16)
	var ivory_tile := _make_mat(Color("FFFDF5"), 0.18, 0.04, Color("FEF3C7"), 0.18)

	cloud_root = Node3D.new()
	cloud_root.position = Vector3(0.0, 0.22, 0.0)
	world_root.add_child(cloud_root)

	# Fiery mushroom stem
	stem_mesh = _add_cyl(cloud_root, Vector3(0.0, 0.65, 0.0), 0.42, 0.72, 1.38, orange_mat, Vector3.ZERO, 22)
	_add_cyl(cloud_root, Vector3(0.0, 0.24, 0.0), 0.92, 1.24, 0.38, red_mat, Vector3.ZERO, 22)

	# Sculpted billowing mushroom cap (kept safely inside y <= 2.25)
	cap_group = Node3D.new()
	cap_group.position = Vector3(0.0, 1.36, 0.0)
	cloud_root.add_child(cap_group)
	_add_sphere(cap_group, Vector3(0.0, 0.08, 0.0), 0.98, core_mat, Vector3(1.38, 0.72, 1.18), 24)
	for i in range(8):
		var a := (float(i) / 8.0) * TAU
		var lobe_mat: Material = orange_mat if i % 2 == 0 else red_mat
		_add_sphere(
			cap_group,
			Vector3(cos(a) * 0.92, -0.05 + sin(a * 2.0) * 0.08, sin(a) * 0.72),
			0.54,
			lobe_mat,
			Vector3(1.12, 0.78, 1.0),
			16
		)
	for i in range(5):
		var a2 := (float(i) / 5.0) * TAU + 0.3
		_add_sphere(
			cap_group,
			Vector3(cos(a2) * 0.56, 0.34, sin(a2) * 0.42),
			0.44,
			smoke_amber if i % 2 == 0 else orange_mat,
			Vector3(1.15, 0.76, 1.0),
			14
		)

	# White Mach condensation ring around stem
	mach_mat = _make_mat(Color("FEF9C3"), 0.14, 0.0, Color("FFFFFF"), 1.35, 0.82, true)
	mach_ring = _add_torus(cloud_root, Vector3(0.0, 0.96, 0.0), 0.82, 0.96, mach_mat, Vector3(12.0, 0.0, 0.0), 32)
	mach_ring.visible = false

	# Twin fiery expanding shockwave rings
	ring_gold_mat = _make_mat(Color("FDE047"), 0.12, 0.0, Color("FACC15"), 1.7, 0.0, true)
	ring_gold = _add_torus(world_root, Vector3(0.0, 0.35, 0.0), 1.25, 1.42, ring_gold_mat, Vector3.ZERO, 36)
	ring_gold.visible = false

	ring_red_mat = _make_mat(Color("FB923C"), 0.14, 0.0, Color("EF4444"), 1.5, 0.0, true)
	ring_red = _add_torus(world_root, Vector3(0.0, 0.95, -0.25), 1.32, 1.46, ring_red_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_red.visible = false

	# 20 blasted emerald table shards & ivory mahjong tiles
	for i in range(20):
		var is_tile := i % 2 == 0
		var node := _add_box(
			world_root,
			Vector3.ZERO,
			Vector3(0.28, 0.38, 0.14) if is_tile else Vector3(0.36, 0.12, 0.28),
			ivory_tile if is_tile else emerald_shard
		)
		node.visible = false
		var ang := (float(i) / 20.0) * TAU + rng.randf_range(-0.18, 0.18)
		debris.append({
			"node": node,
			"vx": cos(ang) * rng.randf_range(2.6, 4.9),
			"vy": rng.randf_range(2.6, 5.2),
			"vz": sin(ang) * rng.randf_range(1.1, 2.2),
			"rot": Vector3(rng.randf_range(-9, 9), rng.randf_range(-10, 10), rng.randf_range(-9, 9)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		cloud_root.visible = false
		mach_ring.visible = false
		ring_gold.visible = false
		ring_red.visible = false
		for dd in debris:
			var n: Node3D = dd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	cloud_root.visible = true
	set_shadow(Vector3.ZERO, 1.35 * tail, 0.95 * tail, 0.38 * tail)

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		var sc := lerpf(0.28, 1.06, _ease_out_cubic(p))
		cloud_root.scale = Vector3(sc, lerpf(0.22, 0.94, p), sc)
		core_mat.emission_energy_multiplier = 1.4 + p * 1.4
		mach_ring.visible = false
		ring_gold.visible = false
		ring_red.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	var bloom := lerpf(1.14, 1.0, _ease_out_cubic(minf(1.0, dt / 0.35)))
	cloud_root.scale = Vector3(bloom * (0.98 + dt * 0.09) * tail, bloom * (0.96 + dt * 0.05) * tail, bloom * (0.98 + dt * 0.09) * tail)
	cap_group.rotation_degrees = Vector3(0.0, dt * 28.0, 0.0)
	core_mat.emission_energy_multiplier = (2.1 - minf(1.0, dt * 0.65) * 0.9) * tail

	mach_ring.visible = dt < 1.10 and tail > 0.02
	if mach_ring.visible:
		var mp := dt / 1.10
		mach_ring.scale = Vector3.ONE * (0.85 + _ease_out_cubic(mp) * 1.65)
		mach_mat.albedo_color = Color(1.0, 0.97, 0.78, (1.0 - mp) * 0.85 * tail)

	if dt < 0.88:
		var wp := dt / 0.88
		ring_gold.visible = true
		ring_gold.scale = Vector3.ONE * (0.68 + _ease_out_cubic(wp) * 2.15)
		ring_gold_mat.albedo_color = Color(0.99, 0.88, 0.28, (1.0 - wp) * 0.92)
	else:
		ring_gold.visible = false

	if dt > 0.08 and dt < 0.98:
		var wp2 := (dt - 0.08) / 0.90
		ring_red.visible = true
		ring_red.scale = Vector3.ONE * (0.64 + _ease_out_cubic(wp2) * 1.85)
		ring_red_mat.albedo_color = Color(0.98, 0.57, 0.24, (1.0 - wp2) * 0.86)
	else:
		ring_red.visible = false

	for dd in debris:
		var node: Node3D = dd["node"]
		node.visible = tail > 0.01
		var x: float = float(dd["vx"]) * dt
		var y: float = 0.55 + float(dd["vy"]) * dt - 4.9 * dt * dt
		if y < 0.08:
			y = 0.08 + absf(y - 0.08) * 0.25
		var z: float = float(dd["vz"]) * dt
		node.position = Vector3(clampf(x, -3.4, 3.4), clampf(y, 0.08, 2.55), z)
		node.rotation = dd["rot"] * (dt + 0.14)
		node.scale = Vector3.ONE * tail
