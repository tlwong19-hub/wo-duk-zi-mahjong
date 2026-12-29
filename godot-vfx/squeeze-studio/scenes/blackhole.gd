extends "res://common/squeeze_base.gd"

var horizon_ring: MeshInstance3D
var acc_cyan: MeshInstance3D
var acc_mag: MeshInstance3D
var horizon_mat: StandardMaterial3D
var cyan_mat: StandardMaterial3D
var mag_mat: StandardMaterial3D
var shock_ring: MeshInstance3D
var shock_mat: StandardMaterial3D
var motes: Array[Dictionary] = []


func _get_seed() -> int:
	return 404999


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 0.0, 9.6), Vector3.ZERO, 38.0)
	key_light.light_color = Color(0.84, 0.88, 1.0)
	key_light.light_energy = 1.95
	rim_light.light_color = Color(0.85, 0.45, 1.0)
	rim_light.light_energy = 1.65
	add_glint_light(Vector3(-1.8, 2.2, 4.4), Color("A855F7"), 2.5)
	add_glint_light(Vector3(1.8, -1.8, 4.2), Color("38BDF8"), 2.3)

	horizon_mat = _make_mat(Color("3B0764"), 0.14, 0.35, Color("C084FC"), 1.35)
	cyan_mat = _make_mat(Color("67E8F9"), 0.12, 0.22, Color("06B6D4"), 1.35)
	mag_mat = _make_mat(Color("F472B6"), 0.12, 0.22, Color("EC4899"), 1.25)
	var star_mat := _make_mat(Color("E0F2FE"), 0.08, 0.12, Color("C4B5FD"), 1.65)

	# Dark obsidian-violet event-horizon ring (sanctuary kept open)
	horizon_ring = _add_torus(world_root, Vector3.ZERO, 1.32, 1.46, horizon_mat, Vector3(90.0, 0.0, 0.0), 48)
	# Twin tilted relativistic accretion rings
	acc_cyan = _add_torus(world_root, Vector3(0.0, 0.0, 0.08), 1.56, 1.68, cyan_mat, Vector3(76.0, 18.0, 0.0), 48)
	acc_mag = _add_torus(world_root, Vector3(0.0, 0.0, -0.08), 1.80, 1.91, mag_mat, Vector3(104.0, -22.0, 0.0), 48)

	# 24 starlight prism motes spiraling inward seamlessly during loop
	var mmats := [cyan_mat, mag_mat, star_mat]
	for i in range(24):
		var pr := _add_prism(world_root, Vector3.ZERO, Vector3(0.14, 0.28, 0.12), mmats[i % mmats.size()])
		motes.append({
			"node": pr,
			"base_ang": (float(i) / 24.0) * TAU,
			"phase": float(i) / 24.0,
			"zoff": rng.randf_range(-0.24, 0.24),
		})

	shock_mat = _make_mat(Color("67E8F9"), 0.10, 0.0, Color("E879F9"), 1.95, 0.0, true)
	shock_ring = _add_torus(world_root, Vector3.ZERO, 1.30, 1.50, shock_mat, Vector3(90.0, 0.0, 0.0), 48)
	shock_ring.visible = false


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		horizon_ring.visible = false
		acc_cyan.visible = false
		acc_mag.visible = false
		shock_ring.visible = false
		for md in motes:
			(md["node"] as Node3D).visible = false
		return

	horizon_ring.visible = true
	acc_cyan.visible = true
	acc_mag.visible = true

	if idx < LOOP_FRAMES:
		var u := float(idx) / float(LOOP_FRAMES)
		var pulse := 1.0 + sin(u * TAU * 2.0) * 0.03
		horizon_ring.scale = Vector3.ONE * pulse
		acc_cyan.rotation_degrees = Vector3(82.0 + sin(u * TAU) * 8.0, 0.0, 14.0 + cos(u * TAU) * 8.0)
		acc_mag.rotation_degrees = Vector3(98.0 - cos(u * TAU) * 8.0, 0.0, -16.0 + sin(u * TAU) * 8.0)
		shock_ring.visible = false

		for md in motes:
			var pr: Node3D = md["node"]
			pr.visible = true
			# Seamless periodic inward spiral (outer r=2.55 -> inner rim r=1.38)
			var fp := fposmod(float(md["phase"]) + u * 2.0, 1.0)
			var r := lerpf(2.55, 1.38, fp)
			var ang: float = float(md["base_ang"]) + fp * TAU * 0.65 + u * TAU
			var edge_fade := sin(fp * PI)
			pr.position = Vector3(cos(ang) * r, sin(ang) * r, float(md["zoff"]))
			pr.rotation = Vector3(fp * 5.0, ang, -ang)
			pr.scale = Vector3.ONE * (0.28 + edge_fade * 0.92)
		return

	# Quasar burst phase (f32..f46)
	var bp := float(idx - CLIMAX_FRAME) / float(TOTAL_FRAMES - 1 - CLIMAX_FRAME)
	var ep := _ease_out_cubic(bp)
	var fade := clampf(1.0 - bp * 1.05, 0.0, 1.0)
	horizon_ring.scale = Vector3.ONE * (0.86 + ep * 1.05)
	acc_cyan.scale = Vector3.ONE * (1.0 + ep * 0.92)
	acc_mag.scale = Vector3.ONE * (1.0 + ep * 0.85)
	horizon_mat.albedo_color = Color(0.65, 0.33, 0.97, fade)
	cyan_mat.albedo_color = Color(0.40, 0.91, 0.98, fade)
	mag_mat.albedo_color = Color(0.96, 0.45, 0.71, fade)

	shock_ring.visible = fade > 0.02
	shock_ring.scale = Vector3.ONE * (0.90 + ep * 1.15)
	shock_mat.albedo_color = Color(0.75, 0.88, 1.0, fade * 0.96)

	for md in motes:
		var pr: Node3D = md["node"]
		pr.visible = fade > 0.02
		var ang: float = float(md["base_ang"]) + bp * 1.2
		var r: float = 1.48 + ep * 1.55
		pr.position = Vector3(cos(ang) * r, sin(ang) * r, float(md["zoff"]))
		pr.rotation = Vector3(bp * 6.0, ang, -ang)
		pr.scale = Vector3.ONE * (fade * 1.1)
