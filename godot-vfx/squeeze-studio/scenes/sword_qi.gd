extends "res://common/squeeze_base.gd"

var array_ring: MeshInstance3D
var array_mat: StandardMaterial3D
var blade_mat: StandardMaterial3D
var gold_mat: StandardMaterial3D
var slash_a: MeshInstance3D
var slash_b: MeshInstance3D
var slash_mat: StandardMaterial3D
var shock_ring: MeshInstance3D
var shock_mat: StandardMaterial3D
var swords: Array[Dictionary] = []
var shards: Array[Dictionary] = []


func _get_seed() -> int:
	return 991188


func _build_immortal_sword(blade: Material, guard: Material, grip: Material) -> Node3D:
	var s := Node3D.new()
	# Diamond-profile glowing cyan-jade blade pointing +Y
	_add_box(s, Vector3(0.0, 0.34, 0.0), Vector3(0.11, 0.72, 0.045), blade)
	_add_prism(s, Vector3(0.0, 0.80, 0.0), Vector3(0.12, 0.24, 0.05), blade)
	# Winged brushed champagne-gold cross-guard
	_add_box(s, Vector3(0.0, -0.02, 0.0), Vector3(0.36, 0.08, 0.08), guard)
	_add_prism(s, Vector3(-0.20, 0.01, 0.0), Vector3(0.09, 0.12, 0.07), guard, Vector3(0.0, 0.0, 90.0))
	_add_prism(s, Vector3(0.20, 0.01, 0.0), Vector3(0.09, 0.12, 0.07), guard, Vector3(0.0, 0.0, -90.0))
	# Dark jade-wrapped grip + golden pommel crystal
	_add_cyl(s, Vector3(0.0, -0.18, 0.0), 0.036, 0.040, 0.28, grip, Vector3.ZERO, 10)
	_add_sphere(s, Vector3(0.0, -0.35, 0.0), 0.062, guard, Vector3.ONE, 10)
	return s


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 0.0, 9.6), Vector3.ZERO, 38.0)
	key_light.light_color = Color(0.88, 0.98, 1.0)
	key_light.light_energy = 2.1
	rim_light.light_color = Color(0.42, 0.92, 1.0)
	rim_light.light_energy = 1.6
	add_glint_light(Vector3(-1.8, 2.0, 4.4), Color("67E8F9"), 2.5)
	add_glint_light(Vector3(1.8, -1.8, 4.2), Color("FDE047"), 2.1)

	blade_mat = _make_mat(Color("A5F3FC"), 0.10, 0.28, Color("06B6D4"), 1.30)
	gold_mat = _make_mat(Color("F6D98B"), 0.16, 0.42, Color("F59E0B"), 0.58)
	var grip_mat := _make_mat(Color("1E293B"), 0.34, 0.22)
	array_mat = _make_mat(Color("22D3EE"), 0.14, 0.20, Color("06B6D4"), 1.15)

	# Bagua sword-array ring framing the card sanctuary
	array_ring = _add_torus(world_root, Vector3(0.0, 0.0, -0.06), 1.44, 1.54, array_mat, Vector3(90.0, 0.0, 0.0), 8)

	# 6 Immortal Flying Swords orbiting in hexagonal formation
	for i in range(6):
		var sw := _build_immortal_sword(blade_mat, gold_mat, grip_mat)
		world_root.add_child(sw)
		swords.append({
			"node": sw,
			"base_ang": (float(i) / 6.0) * TAU,
			"rad": 1.72,
		})

	# 18 sharp cyan sword-qi light shards
	var qmats := [blade_mat, gold_mat]
	for i in range(18):
		var q := _add_prism(world_root, Vector3.ZERO, Vector3(0.09, 0.30, 0.07), qmats[i % 2])
		shards.append({
			"node": q,
			"base_ang": (float(i) / 18.0) * TAU,
			"rad": rng.randf_range(1.98, 2.42),
			"zoff": rng.randf_range(-0.22, 0.24),
		})

	# Crossed 3D cyan-gold sword slash beams on reveal burst (十字劍光斬開)
	slash_mat = _make_mat(Color("ECFEFF"), 0.06, 0.0, Color("22D3EE"), 2.1, 0.0, true)
	slash_a = _add_box(world_root, Vector3(0.0, 0.0, 0.22), Vector3(0.18, 4.4, 0.08), slash_mat, Vector3(0.0, 0.0, 38.0))
	slash_b = _add_box(world_root, Vector3(0.0, 0.0, 0.26), Vector3(0.18, 4.4, 0.08), slash_mat, Vector3(0.0, 0.0, -38.0))
	slash_a.visible = false
	slash_b.visible = false

	shock_mat = _make_mat(Color("67E8F9"), 0.10, 0.0, Color("06B6D4"), 1.9, 0.0, true)
	shock_ring = _add_torus(world_root, Vector3.ZERO, 1.38, 1.54, shock_mat, Vector3(90.0, 0.0, 0.0), 48)
	shock_ring.visible = false


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		array_ring.visible = false
		slash_a.visible = false
		slash_b.visible = false
		shock_ring.visible = false
		for sd in swords:
			(sd["node"] as Node3D).visible = false
		for qd in shards:
			(qd["node"] as Node3D).visible = false
		return

	array_ring.visible = true

	if idx < LOOP_FRAMES:
		var u := float(idx) / float(LOOP_FRAMES)
		array_ring.scale = Vector3.ONE * (1.0 + sin(u * TAU * 2.0) * 0.025)
		array_ring.rotation_degrees = Vector3(90.0 + sin(u * TAU) * 6.0, 0.0, cos(u * TAU) * 5.0)
		slash_a.visible = false
		slash_b.visible = false
		shock_ring.visible = false

		for sd in swords:
			var sw: Node3D = sd["node"]
			sw.visible = true
			var ang: float = float(sd["base_ang"]) + u * TAU
			var r: float = float(sd["rad"]) + sin(u * TAU * 2.0 + ang) * 0.06
			sw.position = Vector3(cos(ang) * r, sin(ang) * r, 0.10 + sin(ang * 2.0) * 0.10)
			# Swords point tangentially along orbit with slight outward gleam
			sw.rotation = Vector3(sin(u * TAU) * 0.12, 0.0, ang - 0.18)
			sw.scale = Vector3.ONE * 0.94

		for qd in shards:
			var q: Node3D = qd["node"]
			q.visible = true
			var ang: float = float(qd["base_ang"]) - u * TAU
			var r: float = float(qd["rad"])
			q.position = Vector3(cos(ang) * r, sin(ang) * r, float(qd["zoff"]))
			q.rotation = Vector3(0.0, 0.0, ang - PI * 0.5)
			q.scale = Vector3.ONE * (0.78 + absf(sin(u * TAU * 2.0 + ang)) * 0.35)
		return

	# Cross-slash burst phase (f32..f46)
	var bp := float(idx - CLIMAX_FRAME) / float(TOTAL_FRAMES - 1 - CLIMAX_FRAME)
	var ep := _ease_out_cubic(bp)
	var fade := clampf(1.0 - bp * 1.05, 0.0, 1.0)
	array_ring.scale = Vector3.ONE * (1.0 + ep * 0.92)
	array_mat.albedo_color = Color(0.13, 0.83, 0.93, fade)

	slash_a.visible = fade > 0.02
	slash_b.visible = fade > 0.02
	slash_mat.albedo_color = Color(0.92, 1.0, 1.0, fade)
	slash_a.scale = Vector3(1.5 * fade, 0.45 + ep * 0.72, 1.0)
	slash_b.scale = Vector3(1.5 * fade, 0.45 + ep * 0.72, 1.0)

	shock_ring.visible = fade > 0.02
	shock_ring.scale = Vector3.ONE * (0.94 + ep * 1.12)
	shock_mat.albedo_color = Color(0.40, 0.91, 0.98, fade * 0.95)

	for sd in swords:
		var sw: Node3D = sd["node"]
		sw.visible = fade > 0.02
		var ang: float = float(sd["base_ang"]) + bp * 0.45
		var r: float = float(sd["rad"]) + ep * 1.25
		sw.position = Vector3(cos(ang) * r, sin(ang) * r, 0.14)
		# Point outward cleanly as swords burst radially
		sw.rotation = Vector3(0.0, 0.0, ang - PI * 0.5)
		sw.scale = Vector3.ONE * (1.05 * fade)

	for qd in shards:
		var q: Node3D = qd["node"]
		q.visible = fade > 0.02
		var ang: float = float(qd["base_ang"]) + bp * 0.65
		var r: float = float(qd["rad"]) + ep * 0.72
		q.position = Vector3(cos(ang) * r, sin(ang) * r, float(qd["zoff"]))
		q.rotation = Vector3(0.0, 0.0, ang - PI * 0.5)
		q.scale = Vector3.ONE * fade
