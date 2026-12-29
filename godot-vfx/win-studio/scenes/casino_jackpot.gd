extends "res://common/win_base.gd"

var machine_root: Node3D
var reels: Array[Node3D] = []
var beacon_mat: StandardMaterial3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var chips: Array[Dictionary] = []
var coins: Array[Dictionary] = []


func _get_seed() -> int:
	return 777777


func _build_7_glyph(parent: Node3D, mat: Material) -> void:
	_add_box(parent, Vector3(0.0, 0.22, 0.0), Vector3(0.36, 0.10, 0.08), mat)
	_add_box(parent, Vector3(0.05, -0.04, 0.0), Vector3(0.11, 0.50, 0.08), mat, Vector3(0.0, 0.0, -22.0))


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.15, 9.8), Vector3(0.0, 1.12, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.94, 0.80)
	key_light.light_energy = 2.15
	rim_light.light_color = Color(1.0, 0.82, 0.45)
	rim_light.light_energy = 1.4
	add_glint_light(Vector3(-1.5, 3.6, 4.6), Color("FFF3B0"), 2.6)

	var gold_mat := _make_mat(Color("FACC15"), 0.16, 0.44, Color("F59E0B"), 0.48)
	var crimson_mat := _make_mat(Color("DC2626"), 0.22, 0.16, Color("EF4444"), 0.35)
	var ivory_mat := _make_mat(Color("FFFDF5"), 0.18, 0.02, Color("FFF8E1"), 0.16)
	var dark_trim := _make_mat(Color("27272A"), 0.24, 0.24)
	var green_chip := _make_mat(Color("0D9488"), 0.22, 0.14)
	var blue_chip := _make_mat(Color("2563EB"), 0.22, 0.14)
	beacon_mat = _make_mat(Color("FEF08A"), 0.10, 0.0, Color("EF4444"), 1.6)

	# 3D Macau VIP 777 Slot Marquee
	machine_root = Node3D.new()
	machine_root.position = Vector3(0.0, 1.18, 0.0)
	world_root.add_child(machine_root)

	_add_box(machine_root, Vector3(0.0, 0.0, -0.18), Vector3(2.85, 1.48, 0.72), crimson_mat)
	_add_box(machine_root, Vector3(0.0, 0.78, -0.14), Vector3(2.96, 0.18, 0.78), gold_mat)
	_add_box(machine_root, Vector3(0.0, -0.78, -0.14), Vector3(2.96, 0.18, 0.78), gold_mat)
	_add_box(machine_root, Vector3(-1.42, 0.0, -0.14), Vector3(0.18, 1.56, 0.78), gold_mat)
	_add_box(machine_root, Vector3(1.42, 0.0, -0.14), Vector3(0.18, 1.56, 0.78), gold_mat)
	# Flashing top jackpot beacon dome
	_add_cyl(machine_root, Vector3(0.0, 0.96, -0.10), 0.30, 0.36, 0.16, gold_mat, Vector3.ZERO, 20)
	_add_sphere(machine_root, Vector3(0.0, 1.14, -0.10), 0.26, beacon_mat, Vector3(1.0, 0.9, 1.0), 16)

	# 3 Glossy spinning 777 reels
	for i in range(3):
		var rx := (float(i) - 1.0) * 0.86
		var rnode := Node3D.new()
		rnode.position = Vector3(rx, 0.0, 0.16)
		machine_root.add_child(rnode)
		_add_cyl(rnode, Vector3.ZERO, 0.42, 0.42, 0.68, ivory_mat, Vector3(0.0, 0.0, 90.0), 20)
		_build_7_glyph(rnode, crimson_mat)
		(rnode.get_child(rnode.get_child_count() - 1) as Node3D).position.z = 0.42
		(rnode.get_child(rnode.get_child_count() - 2) as Node3D).position.z = 0.42
		reels.append(rnode)

	ring_gold_mat = _make_mat(Color("FDE047"), 0.14, 0.0, Color("FACC15"), 1.6, 0.0, true)
	ring_gold = _add_torus(world_root, Vector3(0.0, 1.18, -0.35), 1.45, 1.56, ring_gold_mat, Vector3(90.0, 0.0, 0.0), 32)
	ring_gold.visible = false

	# 20 Tumbling Macau VIP casino chips
	var cmats := [crimson_mat, green_chip, blue_chip, dark_trim]
	for i in range(20):
		var ch := Node3D.new()
		_add_cyl(ch, Vector3.ZERO, 0.26, 0.26, 0.075, cmats[i % 4], Vector3.ZERO, 16)
		_add_torus(ch, Vector3.ZERO, 0.16, 0.20, gold_mat, Vector3.ZERO, 16)
		ch.visible = false
		world_root.add_child(ch)
		var ang := (float(i) / 20.0) * TAU + rng.randf_range(-0.18, 0.18)
		chips.append({
			"node": ch,
			"rad": rng.randf_range(1.9, 3.1),
			"phase": ang,
			"rot": Vector3(rng.randf_range(-9, 9), rng.randf_range(-10, 10), rng.randf_range(-9, 9)),
		})

	# 16 Spinning gold coins
	for i in range(16):
		var cn := _add_cyl(world_root, Vector3.ZERO, 0.19, 0.19, 0.048, gold_mat, Vector3(90, 0, 0), 14)
		cn.visible = false
		coins.append({
			"node": cn,
			"rad": rng.randf_range(1.6, 2.9),
			"phase": (float(i) / 16.0) * TAU + 0.22,
			"rot": Vector3(rng.randf_range(-10, 10), rng.randf_range(-12, 12), rng.randf_range(-10, 10)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		machine_root.visible = false
		ring_gold.visible = false
		for cd in chips:
			var n: Node3D = cd["node"]
			n.visible = false
		for cd in coins:
			var n: Node3D = cd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var t := float(idx) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	machine_root.visible = true
	set_shadow(Vector3.ZERO, 1.0, 0.7, 0.0)
	beacon_mat.emission_energy_multiplier = 1.4 + absf(sin(t * 14.0)) * 2.0

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		machine_root.scale = Vector3.ONE * lerpf(0.32, 1.04, _ease_out_back(p))
		machine_root.rotation_degrees = Vector3(8.0, sin(p * PI) * 14.0, 0.0)
		for i in range(3):
			reels[i].rotation_degrees = Vector3(t * (720.0 + float(i) * 140.0), 0.0, 0.0)
		ring_gold.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	machine_root.scale = Vector3.ONE * (1.02 * (0.96 + sin(dt * 8.0) * 0.04) * tail)
	machine_root.rotation_degrees = Vector3(sin(dt * 3.0) * 6.0, sin(dt * 2.2) * 12.0, 0.0)
	# Reels lock dramatically on 7-7-7!
	for i in range(3):
		var lock_t := float(i) * 0.14
		if dt < lock_t:
			reels[i].rotation_degrees = Vector3(dt * 900.0, 0.0, 0.0)
		else:
			reels[i].rotation_degrees = Vector3(0.0, 0.0, 0.0)

	if dt < 0.78:
		var wp := dt / 0.78
		var ewp := _ease_out_cubic(wp)
		ring_gold.visible = true
		ring_gold.scale = Vector3.ONE * (0.75 + ewp * 1.7)
		ring_gold_mat.albedo_color = Color(0.99, 0.88, 0.28, (1.0 - wp) * 0.92)
	else:
		ring_gold.visible = false

	var spread := _ease_out_cubic(dt / 0.40)
	for cd in chips:
		var node: Node3D = cd["node"]
		node.visible = tail > 0.01
		var ang: float = float(cd["phase"]) + dt * 1.6
		var r: float = float(cd["rad"]) * spread
		node.position = Vector3(cos(ang) * r, 1.18 + sin(ang) * r * 0.68, 0.35 + cos(ang * 2.0) * 0.45)
		node.rotation = cd["rot"] * (dt + 0.15)
		node.scale = Vector3.ONE * tail

	for cn in coins:
		var node: Node3D = cn["node"]
		node.visible = tail > 0.01
		var ang: float = float(cn["phase"]) - dt * 1.9
		var r: float = float(cn["rad"]) * spread
		node.position = Vector3(cos(ang) * r, 1.18 + sin(ang) * r * 0.72, 0.25 + sin(ang * 2.0) * 0.42)
		node.rotation = cn["rot"] * (dt + 0.15)
		node.scale = Vector3.ONE * tail
