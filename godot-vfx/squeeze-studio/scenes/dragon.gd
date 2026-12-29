extends "res://common/squeeze_base.gd"

var inner_halo: MeshInstance3D
var halo_mat: StandardMaterial3D
var dragon_root: Node3D
var head_root: Node3D
var pearl: MeshInstance3D
var shock_gold: MeshInstance3D
var shock_gold_mat: StandardMaterial3D
var shock_jade: MeshInstance3D
var shock_jade_mat: StandardMaterial3D
var body_segs: Array[Node3D] = []
var orbs: Array[Dictionary] = []


func _get_seed() -> int:
	return 888168


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 0.0, 9.6), Vector3.ZERO, 38.0)
	key_light.light_color = Color(1.0, 0.96, 0.82)
	key_light.light_energy = 2.1
	rim_light.light_color = Color(0.45, 0.96, 0.78)
	rim_light.light_energy = 1.55
	add_glint_light(Vector3(-1.8, 2.2, 4.4), Color("FDE047"), 2.5)
	add_glint_light(Vector3(1.8, -1.8, 4.2), Color("34D399"), 2.2)

	var gold_mat := _make_mat(Color("FACC15"), 0.16, 0.42, Color("F59E0B"), 0.65)
	var jade_mat := _make_mat(Color("10B981"), 0.20, 0.20, Color("059669"), 0.62)
	var jade_bright := _make_mat(Color("6EE7B7"), 0.16, 0.16, Color("34D399"), 0.88)
	var pearl_mat := _make_mat(Color("FFFBEB"), 0.08, 0.12, Color("FDE047"), 1.75)
	var eye_mat := _make_mat(Color("FEF08A"), 0.08, 0.0, Color("EF4444"), 1.55)
	halo_mat = _make_mat(Color("FDE047"), 0.14, 0.36, Color("F59E0B"), 0.72)

	# Inner imperial gold halo framing the card sanctuary
	inner_halo = _add_torus(world_root, Vector3(0.0, 0.0, -0.10), 1.34, 1.44, halo_mat, Vector3(90.0, 0.0, 0.0), 48)

	# Coiled 26-segment Imperial Emerald-Jade & Gold Eastern Dragon
	dragon_root = Node3D.new()
	world_root.add_child(dragon_root)

	for i in range(26):
		var seg := Node3D.new()
		var frac := float(i) / 25.0 # 0 = tail, 1 = neck
		var r := lerpf(0.11, 0.24, frac)
		var sm: Material = gold_mat if i % 2 == 0 else jade_mat
		_add_sphere(seg, Vector3.ZERO, r, sm, Vector3(1.18, 0.90, 0.90), 14)
		if i % 2 == 0 and i > 2:
			_add_prism(seg, Vector3(0.0, r * 0.98, 0.0), Vector3(0.11, 0.22, 0.09), jade_bright if i % 4 == 0 else gold_mat)
		dragon_root.add_child(seg)
		body_segs.append(seg)

	# Sculpted Imperial Dragon Head
	head_root = Node3D.new()
	dragon_root.add_child(head_root)
	_add_sphere(head_root, Vector3.ZERO, 0.28, gold_mat, Vector3(1.26, 0.92, 0.94), 16)
	_add_box(head_root, Vector3(0.28, -0.04, 0.0), Vector3(0.38, 0.20, 0.26), jade_bright)
	_add_box(head_root, Vector3(0.26, -0.15, 0.0), Vector3(0.32, 0.08, 0.20), gold_mat)
	_add_sphere(head_root, Vector3(0.12, 0.11, 0.20), 0.068, eye_mat, Vector3.ONE, 10)
	_add_sphere(head_root, Vector3(0.12, 0.11, -0.20), 0.068, eye_mat, Vector3.ONE, 10)
	# Horns & whiskers
	_add_cyl(head_root, Vector3(-0.18, 0.32, 0.14), 0.015, 0.052, 0.44, gold_mat, Vector3(20.0, 0.0, 38.0), 8)
	_add_cyl(head_root, Vector3(-0.18, 0.32, -0.14), 0.015, 0.052, 0.44, gold_mat, Vector3(-20.0, 0.0, 38.0), 8)
	_add_cyl(head_root, Vector3(0.38, -0.06, 0.18), 0.012, 0.025, 0.34, gold_mat, Vector3(40.0, 0.0, -56.0), 8)
	_add_cyl(head_root, Vector3(0.38, -0.06, -0.18), 0.012, 0.025, 0.34, gold_mat, Vector3(-40.0, 0.0, -56.0), 8)

	# Glowing Dragon Pearl chased around the ring
	pearl = _add_sphere(dragon_root, Vector3.ZERO, 0.20, pearl_mat, Vector3.ONE, 16)

	# 16 auspicious jade/gold energy orbs
	for i in range(16):
		var om: Material = gold_mat if i % 2 == 0 else jade_bright
		var orb := _add_sphere(world_root, Vector3.ZERO, rng.randf_range(0.06, 0.11), om, Vector3.ONE, 10)
		orbs.append({
			"node": orb,
			"base_ang": (float(i) / 16.0) * TAU,
			"rad": rng.randf_range(2.04, 2.46),
			"zoff": rng.randf_range(-0.22, 0.24),
		})

	shock_gold_mat = _make_mat(Color("FDE047"), 0.10, 0.0, Color("FACC15"), 1.9, 0.0, true)
	shock_gold = _add_torus(world_root, Vector3.ZERO, 1.38, 1.56, shock_gold_mat, Vector3(90.0, 0.0, 0.0), 48)
	shock_gold.visible = false

	shock_jade_mat = _make_mat(Color("34D399"), 0.12, 0.0, Color("10B981"), 1.75, 0.0, true)
	shock_jade = _add_torus(world_root, Vector3(0.0, 0.0, -0.14), 1.24, 1.38, shock_jade_mat, Vector3(90.0, 0.0, 0.0), 48)
	shock_jade.visible = false


func _pose_dragon(head_ang: float, rad_scale: float, elem_scale: float) -> void:
	var n := body_segs.size()
	var arc := TAU * 0.78
	for i in range(n):
		var frac := float(i) / float(n - 1)
		var ang := head_ang - (1.0 - frac) * arc
		var r := (1.68 + sin(ang * 3.0) * 0.08) * rad_scale
		var z := sin(ang * 2.0) * 0.26
		var seg := body_segs[i]
		seg.position = Vector3(cos(ang) * r, sin(ang) * r, z)
		seg.rotation = Vector3(0.0, 0.0, ang + PI * 0.5)
		seg.scale = Vector3.ONE * elem_scale

	var hr := (1.68 + sin(head_ang * 3.0) * 0.08) * rad_scale
	head_root.position = Vector3(cos(head_ang) * hr, sin(head_ang) * hr, sin(head_ang * 2.0) * 0.26)
	head_root.rotation = Vector3(0.0, 0.0, head_ang + PI * 0.5)
	head_root.scale = Vector3.ONE * elem_scale

	var pang := head_ang + 0.30
	var pr := (1.68 + sin(pang * 3.0) * 0.08) * rad_scale
	pearl.position = Vector3(cos(pang) * pr, sin(pang) * pr, sin(pang * 2.0) * 0.26 + 0.10)
	pearl.scale = Vector3.ONE * (elem_scale * (1.0 + absf(sin(head_ang * 2.0)) * 0.18))


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		inner_halo.visible = false
		dragon_root.visible = false
		shock_gold.visible = false
		shock_jade.visible = false
		for od in orbs:
			(od["node"] as Node3D).visible = false
		return

	inner_halo.visible = true
	dragon_root.visible = true

	if idx < LOOP_FRAMES:
		var u := float(idx) / float(LOOP_FRAMES)
		inner_halo.scale = Vector3.ONE * (1.0 + sin(u * TAU * 2.0) * 0.025)
		shock_gold.visible = false
		shock_jade.visible = false
		_pose_dragon(u * TAU, 1.0, 1.0)

		for od in orbs:
			var orb: Node3D = od["node"]
			orb.visible = true
			var ang: float = float(od["base_ang"]) - u * TAU
			var r: float = float(od["rad"])
			orb.position = Vector3(cos(ang) * r, sin(ang) * r, float(od["zoff"]))
			orb.scale = Vector3.ONE * (0.78 + absf(sin(u * TAU * 2.0 + ang)) * 0.38)
		return

	# Imperial burst phase (f32..f46)
	var bp := float(idx - CLIMAX_FRAME) / float(TOTAL_FRAMES - 1 - CLIMAX_FRAME)
	var ep := _ease_out_cubic(bp)
	var fade := clampf(1.0 - bp * 1.05, 0.0, 1.0)
	inner_halo.scale = Vector3.ONE * (1.0 + ep * 0.90)
	halo_mat.albedo_color = Color(0.99, 0.88, 0.28, fade)
	_pose_dragon(TAU + bp * 1.15, 1.0 + ep * 0.65, fade)

	shock_gold.visible = fade > 0.02
	shock_gold.scale = Vector3.ONE * (0.94 + ep * 1.14)
	shock_gold_mat.albedo_color = Color(0.99, 0.88, 0.28, fade * 0.96)

	shock_jade.visible = fade > 0.02
	shock_jade.scale = Vector3.ONE * (0.86 + ep * 1.02)
	shock_jade_mat.albedo_color = Color(0.20, 0.83, 0.60, fade * 0.88)

	for od in orbs:
		var orb: Node3D = od["node"]
		orb.visible = fade > 0.02
		var ang: float = float(od["base_ang"]) + bp * 0.9
		var r: float = float(od["rad"]) + ep * 0.72
		orb.position = Vector3(cos(ang) * r, sin(ang) * r, float(od["zoff"]))
		orb.scale = Vector3.ONE * fade
