extends "res://common/squeeze_base.gd"

var ring_inner: MeshInstance3D
var ring_outer: MeshInstance3D
var mat_gold: StandardMaterial3D
var mat_orange: StandardMaterial3D
var mat_crimson: StandardMaterial3D
var shock_ring: MeshInstance3D
var shock_mat: StandardMaterial3D
var flames: Array[Dictionary] = []
var embers: Array[Dictionary] = []


func _get_seed() -> int:
	return 884422


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 0.0, 9.6), Vector3.ZERO, 38.0)
	key_light.light_color = Color(1.0, 0.90, 0.65)
	key_light.light_energy = 2.15
	rim_light.light_color = Color(1.0, 0.42, 0.18)
	rim_light.light_energy = 1.6
	add_glint_light(Vector3(-1.6, 2.0, 4.4), Color("FDE047"), 2.5)
	add_glint_light(Vector3(1.6, -1.8, 4.2), Color("F97316"), 2.3)

	mat_gold = _make_mat(Color("FEF08A"), 0.14, 0.22, Color("FACC15"), 1.35)
	mat_orange = _make_mat(Color("FB923C"), 0.22, 0.12, Color("EA580C"), 1.20)
	mat_crimson = _make_mat(Color("EF4444"), 0.26, 0.10, Color("DC2626"), 0.95)

	# Dual helical fire vortex rings around card sanctuary
	ring_inner = _add_torus(world_root, Vector3(0.0, 0.0, 0.06), 1.42, 1.54, mat_gold, Vector3(90.0, 0.0, 0.0), 48)
	ring_outer = _add_torus(world_root, Vector3(0.0, 0.0, -0.10), 1.64, 1.78, mat_crimson, Vector3(90.0, 0.0, 0.0), 48)

	# 16 sculpted 3D flame blades whipping seamlessly around perimeter
	var fmats := [mat_gold, mat_orange, mat_crimson, mat_orange]
	for i in range(16):
		var fn := Node3D.new()
		var fm: Material = fmats[i % fmats.size()]
		var scale_h := 0.56 if i % 2 == 0 else 0.42
		_add_prism(fn, Vector3(0.0, scale_h * 0.45, 0.0), Vector3(0.28, scale_h, 0.16), fm)
		_add_sphere(fn, Vector3(0.0, 0.06, 0.0), 0.16, mat_gold if i % 2 == 0 else mat_orange, Vector3(0.95, 1.05, 0.72), 12)
		world_root.add_child(fn)
		flames.append({
			"node": fn,
			"base_ang": (float(i) / 16.0) * TAU,
			"rad": 1.62 if i % 2 == 0 else 1.78,
			"zoff": 0.10 if i % 2 == 0 else -0.08,
		})

	# 20 glowing magma embers spiraling around outer halo
	for i in range(20):
		var em: Material = mat_gold if i % 2 == 0 else mat_orange
		var en := _add_sphere(world_root, Vector3.ZERO, rng.randf_range(0.06, 0.11), em, Vector3.ONE, 10)
		embers.append({
			"node": en,
			"base_ang": (float(i) / 20.0) * TAU + rng.randf_range(-0.14, 0.14),
			"rad": rng.randf_range(1.98, 2.46),
			"zoff": rng.randf_range(-0.24, 0.28),
		})

	shock_mat = _make_mat(Color("FDE047"), 0.12, 0.0, Color("F97316"), 1.9, 0.0, true)
	shock_ring = _add_torus(world_root, Vector3.ZERO, 1.38, 1.60, shock_mat, Vector3(90.0, 0.0, 0.0), 48)
	shock_ring.visible = false


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		ring_inner.visible = false
		ring_outer.visible = false
		shock_ring.visible = false
		for fd in flames:
			(fd["node"] as Node3D).visible = false
		for ed in embers:
			(ed["node"] as Node3D).visible = false
		return

	ring_inner.visible = true
	ring_outer.visible = true

	if idx < LOOP_FRAMES:
		var u := float(idx) / float(LOOP_FRAMES)
		var pulse := 1.0 + sin(u * TAU * 3.0) * 0.03
		ring_inner.scale = Vector3.ONE * pulse
		ring_inner.rotation_degrees = Vector3(90.0 + sin(u * TAU) * 8.0, 0.0, cos(u * TAU) * 6.0)
		ring_outer.scale = Vector3.ONE * (1.0 + cos(u * TAU * 2.0) * 0.03)
		ring_outer.rotation_degrees = Vector3(90.0 - sin(u * TAU) * 9.0, 0.0, -sin(u * TAU) * 7.0)
		mat_gold.emission_energy_multiplier = 1.25 + absf(sin(u * TAU * 3.0)) * 0.45
		mat_orange.emission_energy_multiplier = 1.15 + absf(cos(u * TAU * 2.0)) * 0.40
		shock_ring.visible = false

		for fd in flames:
			var fn: Node3D = fd["node"]
			fn.visible = true
			var ang: float = float(fd["base_ang"]) + u * TAU
			var flicker := 0.88 + sin(u * TAU * 4.0 + ang * 3.0) * 0.22
			var r: float = float(fd["rad"]) * pulse
			fn.position = Vector3(cos(ang) * r, sin(ang) * r, float(fd["zoff"]))
			# Tangent orientation so flame tongues whip seamlessly around ring
			fn.rotation = Vector3(0.0, 0.0, ang - 0.15)
			fn.scale = Vector3(1.0, flicker, 1.0)

		for ed in embers:
			var en: Node3D = ed["node"]
			en.visible = true
			var ang: float = float(ed["base_ang"]) + u * TAU
			var r: float = float(ed["rad"]) + sin(u * TAU * 3.0 + ang) * 0.10
			en.position = Vector3(cos(ang) * r, sin(ang) * r, float(ed["zoff"]))
			en.scale = Vector3.ONE * (0.75 + absf(sin(u * TAU * 3.0 + ang)) * 0.45)
		return

	# Burst phase (f32..f46)
	var bp := float(idx - CLIMAX_FRAME) / float(TOTAL_FRAMES - 1 - CLIMAX_FRAME)
	var ep := _ease_out_cubic(bp)
	var fade := clampf(1.0 - bp * 1.05, 0.0, 1.0)
	ring_inner.scale = Vector3.ONE * (1.0 + ep * 0.90)
	ring_outer.scale = Vector3.ONE * (1.0 + ep * 0.78)
	mat_gold.albedo_color = Color(1.0, 0.94, 0.54, fade)
	mat_orange.albedo_color = Color(0.98, 0.57, 0.24, fade)
	mat_crimson.albedo_color = Color(0.94, 0.27, 0.27, fade)

	shock_ring.visible = fade > 0.02
	shock_ring.scale = Vector3.ONE * (0.96 + ep * 1.12)
	shock_mat.albedo_color = Color(0.99, 0.88, 0.28, fade * 0.95)

	for fd in flames:
		var fn: Node3D = fd["node"]
		fn.visible = fade > 0.02
		var ang: float = float(fd["base_ang"]) + bp * 0.75
		var r: float = float(fd["rad"]) + ep * 1.18
		fn.position = Vector3(cos(ang) * r, sin(ang) * r, float(fd["zoff"]))
		fn.rotation = Vector3(0.0, 0.0, ang - PI * 0.5)
		fn.scale = Vector3(1.1, 1.35 * fade, 1.0) * fade

	for ed in embers:
		var en: Node3D = ed["node"]
		en.visible = fade > 0.02
		var ang: float = float(ed["base_ang"]) + bp * 1.1
		var r: float = float(ed["rad"]) + ep * 0.75
		en.position = Vector3(cos(ang) * r, sin(ang) * r, float(ed["zoff"]))
		en.scale = Vector3.ONE * fade
