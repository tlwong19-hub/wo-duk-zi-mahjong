extends "res://common/squeeze_base.gd"

var astro_root: Node3D
var outer_ring: MeshInstance3D
var inner_ring: MeshInstance3D
var outer_mat: StandardMaterial3D
var inner_mat: StandardMaterial3D
var shock_ring: MeshInstance3D
var shock_mat: StandardMaterial3D
var shock_ring2: MeshInstance3D
var shock_mat2: StandardMaterial3D
var runes: Array[Dictionary] = []
var finials: Array[Node3D] = []
var motes: Array[Dictionary] = []


func _get_seed() -> int:
	return 771101


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 0.0, 9.6), Vector3.ZERO, 38.0)
	key_light.light_color = Color(1.0, 0.94, 0.80)
	key_light.light_energy = 2.05
	rim_light.light_color = Color(0.82, 0.62, 1.0)
	rim_light.light_energy = 1.55
	add_glint_light(Vector3(-1.8, 2.2, 4.4), Color("FDE68A"), 2.4)
	add_glint_light(Vector3(1.8, -1.6, 4.0), Color("C084FC"), 2.1)

	outer_mat = _make_mat(Color("F6D98B"), 0.16, 0.42, Color("F59E0B"), 0.58)
	inner_mat = _make_mat(Color("C084FC"), 0.14, 0.24, Color("9333EA"), 1.05)
	var ivory_pearl := _make_mat(Color("FFF8E1"), 0.12, 0.16, Color("FDE047"), 1.15)
	var violet_gem := _make_mat(Color("E9D5FF"), 0.12, 0.18, Color("A855F7"), 1.35)

	astro_root = Node3D.new()
	world_root.add_child(astro_root)

	# Outer brushed champagne-gold astrolabe ring + tilted accent meridian
	outer_ring = _add_torus(astro_root, Vector3.ZERO, 1.66, 1.78, outer_mat, Vector3(90.0, 0.0, 0.0), 48)
	_add_torus(astro_root, Vector3(0.0, 0.0, -0.10), 1.88, 1.94, inner_mat, Vector3(90.0, 0.0, 0.0), 48)
	# Inner counter-rotating royal-amethyst rune ring
	inner_ring = _add_torus(astro_root, Vector3(0.0, 0.0, 0.08), 1.40, 1.50, inner_mat, Vector3(90.0, 0.0, 0.0), 48)

	# 4 Cardinal ornate gold-violet finial crests
	for i in range(4):
		var fn := Node3D.new()
		_add_prism(fn, Vector3(0.0, 0.16, 0.0), Vector3(0.24, 0.34, 0.12), outer_mat)
		_add_sphere(fn, Vector3(0.0, -0.02, 0.04), 0.10, violet_gem, Vector3.ONE, 12)
		var ang := float(i) * PI * 0.5
		fn.position = Vector3(cos(ang) * 1.98, sin(ang) * 1.98, 0.05)
		fn.rotation = Vector3(0.0, 0.0, ang - PI * 0.5)
		astro_root.add_child(fn)
		finials.append(fn)

	# 12 carved golden rune diamond prisms orbiting cleanly around card sanctuary
	for i in range(12):
		var rm: Material = outer_mat if i % 2 == 0 else ivory_pearl
		var rn := _add_box(world_root, Vector3.ZERO, Vector3(0.16, 0.16, 0.09), rm, Vector3(0.0, 0.0, 45.0))
		runes.append({
			"node": rn,
			"base_ang": (float(i) / 12.0) * TAU,
			"rad": 1.60 if i % 2 == 0 else 1.82,
			"zoff": 0.14 if i % 2 == 0 else -0.08,
		})

	# 18 floating golden stardust pearls
	for i in range(18):
		var mm: Material = ivory_pearl if i % 3 != 0 else violet_gem
		var mt := _add_sphere(world_root, Vector3.ZERO, rng.randf_range(0.055, 0.095), mm, Vector3.ONE, 10)
		motes.append({
			"node": mt,
			"base_ang": (float(i) / 18.0) * TAU + rng.randf_range(-0.12, 0.12),
			"rad": rng.randf_range(2.05, 2.48),
			"dir": 1.0 if i % 2 == 0 else -1.0,
			"zoff": rng.randf_range(-0.22, 0.28),
		})

	# Burst shockwave rings (f32..f47)
	shock_mat = _make_mat(Color("FDE047"), 0.12, 0.0, Color("FACC15"), 1.85, 0.0, true)
	shock_ring = _add_torus(world_root, Vector3.ZERO, 1.38, 1.54, shock_mat, Vector3(90.0, 0.0, 0.0), 48)
	shock_ring.visible = false

	shock_mat2 = _make_mat(Color("C084FC"), 0.12, 0.0, Color("A855F7"), 1.75, 0.0, true)
	shock_ring2 = _add_torus(world_root, Vector3(0.0, 0.0, -0.15), 1.24, 1.38, shock_mat2, Vector3(90.0, 0.0, 0.0), 48)
	shock_ring2.visible = false


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		astro_root.visible = false
		shock_ring.visible = false
		shock_ring2.visible = false
		for rd in runes:
			(rd["node"] as Node3D).visible = false
		for md in motes:
			(md["node"] as Node3D).visible = false
		return

	astro_root.visible = true

	if idx < LOOP_FRAMES:
		var u := float(idx) / float(LOOP_FRAMES)
		var pulse := 1.0 + sin(u * TAU * 2.0) * 0.025
		astro_root.scale = Vector3.ONE * pulse
		astro_root.rotation_degrees = Vector3(sin(u * TAU) * 10.0, cos(u * TAU) * 8.0, u * 360.0)
		outer_mat.emission_energy_multiplier = 0.56 + absf(sin(u * TAU * 2.0)) * 0.35
		inner_mat.emission_energy_multiplier = 1.0 + absf(cos(u * TAU * 2.0)) * 0.48
		shock_ring.visible = false
		shock_ring2.visible = false

		for rd in runes:
			var rn: Node3D = rd["node"]
			rn.visible = true
			var ang: float = float(rd["base_ang"]) - u * TAU
			var r: float = float(rd["rad"]) * pulse
			rn.position = Vector3(cos(ang) * r, sin(ang) * r, float(rd["zoff"]) + sin(u * TAU + ang) * 0.08)
			rn.rotation_degrees = Vector3(0.0, u * 180.0, 45.0 - rad_to_deg(ang))
			rn.scale = Vector3.ONE

		for md in motes:
			var mt: Node3D = md["node"]
			mt.visible = true
			var ang: float = float(md["base_ang"]) + float(md["dir"]) * u * TAU
			var r: float = float(md["rad"]) + sin(u * TAU * 2.0 + ang) * 0.08
			mt.position = Vector3(cos(ang) * r, sin(ang) * r, float(md["zoff"]))
			mt.scale = Vector3.ONE * (0.85 + absf(sin(u * TAU * 2.0 + ang)) * 0.35)
		return

	# Burst phase (f32..f46)
	var bp := float(idx - CLIMAX_FRAME) / float(TOTAL_FRAMES - 1 - CLIMAX_FRAME)
	var ep := _ease_out_cubic(bp)
	var fade := clampf(1.0 - bp * 1.05, 0.0, 1.0)
	astro_root.scale = Vector3.ONE * (1.0 + ep * 0.85)
	astro_root.rotation_degrees = Vector3(0.0, 0.0, bp * 140.0)
	outer_mat.emission_energy_multiplier = 1.65 * fade
	inner_mat.emission_energy_multiplier = 1.85 * fade
	outer_mat.albedo_color = Color(0.99, 0.88, 0.45, fade)
	inner_mat.albedo_color = Color(0.75, 0.52, 0.99, fade)

	shock_ring.visible = fade > 0.02
	shock_ring.scale = Vector3.ONE * (0.95 + ep * 1.05)
	shock_mat.albedo_color = Color(0.99, 0.88, 0.28, fade * 0.95)

	shock_ring2.visible = fade > 0.02
	shock_ring2.scale = Vector3.ONE * (0.88 + ep * 0.92)
	shock_mat2.albedo_color = Color(0.75, 0.52, 0.99, fade * 0.85)

	for rd in runes:
		var rn: Node3D = rd["node"]
		rn.visible = fade > 0.02
		var ang: float = float(rd["base_ang"]) + bp * 0.8
		var r: float = float(rd["rad"]) + ep * 1.25
		rn.position = Vector3(cos(ang) * r, sin(ang) * r, float(rd["zoff"]))
		rn.rotation_degrees = Vector3(bp * 260.0, bp * 180.0, 45.0 + bp * 240.0)
		rn.scale = Vector3.ONE * (fade * 1.15)

	for md in motes:
		var mt: Node3D = md["node"]
		mt.visible = fade > 0.02
		var ang: float = float(md["base_ang"]) + float(md["dir"]) * bp * 1.4
		var r: float = float(md["rad"]) + ep * 0.72
		mt.position = Vector3(cos(ang) * r, sin(ang) * r, float(md["zoff"]))
		mt.scale = Vector3.ONE * fade
