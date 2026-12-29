extends "res://common/win_base.gd"

var circle_root: Node3D
var flower_root: Node3D
var pillar: MeshInstance3D
var pillar_mat: StandardMaterial3D
var ring_pink: MeshInstance3D
var ring_pink_mat: StandardMaterial3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var petals: Array[Dictionary] = []
var hearts: Array[Dictionary] = []


func _get_seed() -> int:
	return 3200520


func _build_hexagram(parent: Node3D, radius: float, mat: Material, y: float) -> void:
	var side := radius * sqrt(3.0)
	var apothem := radius * 0.5
	for tri in range(2):
		var base_deg := float(tri) * 60.0
		for i in range(3):
			var deg := base_deg + float(i) * 120.0
			var rad := deg_to_rad(deg)
			var pos := Vector3(cos(rad) * apothem, y, sin(rad) * apothem)
			_add_box(parent, pos, Vector3(0.08, 0.06, side), mat, Vector3(0.0, -deg, 0.0))


func _build_heart(mat: Material) -> Node3D:
	var h := Node3D.new()
	_add_sphere(h, Vector3(-0.075, 0.055, 0.0), 0.095, mat, Vector3(1.0, 1.0, 0.72), 12)
	_add_sphere(h, Vector3(0.075, 0.055, 0.0), 0.095, mat, Vector3(1.0, 1.0, 0.72), 12)
	_add_prism(h, Vector3(0.0, -0.06, 0.0), Vector3(0.28, 0.24, 0.12), mat, Vector3(0.0, 0.0, 180.0))
	return h


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.35, 10.0), Vector3(0.0, 1.08, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.91, 0.96)
	key_light.light_energy = 2.0
	rim_light.light_color = Color(1.0, 0.78, 0.92)
	rim_light.light_energy = 1.45
	add_glint_light(Vector3(-1.6, 3.3, 4.4), Color("F9A8D4"), 2.4)
	add_glint_light(Vector3(1.6, 2.2, 4.2), Color("FDE68A"), 2.0)

	var sakura_bright := _make_mat(Color("FBCFE8"), 0.18, 0.08, Color("F472B6"), 0.72)
	var sakura_deep := _make_mat(Color("F472B6"), 0.20, 0.12, Color("EC4899"), 0.85)
	var heart_mat := _make_mat(Color("FB7185"), 0.16, 0.12, Color("F43F5E"), 0.72)
	var pearl_mat := _make_mat(Color("FFF1F2"), 0.14, 0.06, Color("FCE7F3"), 0.45)
	var gold_mat := _make_mat(Color("FDE047"), 0.16, 0.42, Color("F59E0B"), 0.60)

	# 3D rotating pink-gold hexagram magic circle on floor plane
	circle_root = Node3D.new()
	circle_root.position = Vector3(0.0, 0.18, 0.0)
	world_root.add_child(circle_root)
	_add_torus(circle_root, Vector3.ZERO, 1.72, 1.84, gold_mat, Vector3.ZERO, 36)
	_add_torus(circle_root, Vector3.ZERO, 1.32, 1.42, sakura_deep, Vector3.ZERO, 36)
	_add_torus(circle_root, Vector3.ZERO, 0.54, 0.62, gold_mat, Vector3.ZERO, 28)
	_build_hexagram(circle_root, 1.66, sakura_bright, 0.02)
	for i in range(6):
		var a := (float(i) / 6.0) * TAU
		_add_sphere(circle_root, Vector3(cos(a) * 1.66, 0.06, sin(a) * 1.66), 0.12, gold_mat, Vector3.ONE, 12)

	# Luminous translucent pink light pillar rising from circle (capped inside frame)
	pillar_mat = _make_mat(Color("F9A8D4"), 0.12, 0.0, Color("F472B6"), 1.35, 0.38, true)
	pillar = _add_cyl(world_root, Vector3(0.0, 1.15, -0.15), 0.88, 1.18, 2.35, pillar_mat, Vector3.ZERO, 28)
	pillar.visible = false

	# 3D 5-petal sakura crystal hovering & blooming at center
	flower_root = Node3D.new()
	flower_root.position = Vector3(0.0, 1.24, 0.25)
	world_root.add_child(flower_root)
	for i in range(5):
		var ang := float(i) * 72.0
		var rad := deg_to_rad(ang)
		var petal_wrap := Node3D.new()
		petal_wrap.rotation_degrees = Vector3(14.0, 0.0, ang)
		flower_root.add_child(petal_wrap)
		var p_mat: Material = sakura_bright if (i % 2 == 0) else pearl_mat
		_add_sphere(petal_wrap, Vector3(0.0, 0.68, 0.06), 0.42, p_mat, Vector3(0.86, 1.28, 0.30), 16)
		_add_prism(petal_wrap, Vector3(0.0, 1.12, 0.09), Vector3(0.32, 0.26, 0.14), sakura_deep, Vector3(0.0, 0.0, 180.0))
		# Golden inner stamen filament
		_add_cyl(flower_root, Vector3(cos(rad + PI * 0.5) * 0.24, sin(rad + PI * 0.5) * 0.24, 0.22), 0.025, 0.025, 0.26, gold_mat, Vector3(90.0, 0.0, ang), 8)
	_add_sphere(flower_root, Vector3(0.0, 0.0, 0.22), 0.28, gold_mat, Vector3(1.0, 1.0, 0.62), 18)

	# Expanding pink & gold shockwave rings
	ring_pink_mat = _make_mat(Color("F472B6"), 0.14, 0.0, Color("EC4899"), 1.65, 0.0, true)
	ring_pink = _add_torus(world_root, Vector3(0.0, 1.24, -0.25), 1.38, 1.50, ring_pink_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_pink.visible = false

	ring_gold_mat = _make_mat(Color("FDE047"), 0.14, 0.0, Color("FACC15"), 1.55, 0.0, true)
	ring_gold = _add_torus(world_root, Vector3(0.0, 1.24, -0.35), 1.15, 1.25, ring_gold_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_gold.visible = false

	# 20 tumbling 3D sakura petals
	var pmats := [sakura_bright, sakura_deep, pearl_mat, gold_mat]
	for i in range(20):
		var pnode := _add_sphere(world_root, Vector3.ZERO, 0.18, pmats[i % pmats.size()], Vector3(0.75, 1.22, 0.24), 12)
		pnode.visible = false
		var ang := (float(i) / 20.0) * TAU + rng.randf_range(-0.14, 0.14)
		petals.append({
			"node": pnode,
			"rad": rng.randf_range(1.75, 3.15),
			"phase": ang,
			"speed": rng.randf_range(0.95, 1.65),
			"yoff": rng.randf_range(-0.35, 0.55),
			"rot": Vector3(rng.randf_range(-6, 6), rng.randf_range(-8, 8), rng.randf_range(-7, 7)),
		})

	# 12 mini 3D hearts rising & orbiting
	for i in range(12):
		var hnode := _build_heart(heart_mat if i % 2 == 0 else sakura_deep)
		hnode.visible = false
		world_root.add_child(hnode)
		var ang := (float(i) / 12.0) * TAU + 0.25
		hearts.append({
			"node": hnode,
			"rad": rng.randf_range(1.45, 2.75),
			"phase": ang,
			"speed": rng.randf_range(1.1, 1.7),
			"rot": Vector3(rng.randf_range(-4, 4), rng.randf_range(-6, 6), rng.randf_range(-4, 4)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		circle_root.visible = false
		flower_root.visible = false
		pillar.visible = false
		ring_pink.visible = false
		ring_gold.visible = false
		for pd in petals:
			var n: Node3D = pd["node"]
			n.visible = false
		for hd in hearts:
			var n: Node3D = hd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var t := float(idx) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	circle_root.visible = true
	flower_root.visible = true
	set_shadow(Vector3.ZERO, 1.0, 0.7, 0.0)

	circle_root.rotation_degrees = Vector3(0.0, t * 72.0, 0.0)

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		var ep := _ease_out_back(p)
		circle_root.scale = Vector3.ONE * lerpf(0.28, 1.05, ep)
		flower_root.scale = Vector3.ONE * lerpf(0.20, 0.96, ep)
		flower_root.rotation_degrees = Vector3(8.0, sin(p * PI) * 28.0, -p * 72.0)
		pillar.visible = p > 0.35
		pillar_mat.albedo_color = Color(0.98, 0.66, 0.83, (p - 0.35) * 0.42)
		ring_pink.visible = false
		ring_gold.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	circle_root.scale = Vector3.ONE * (1.06 * tail)
	flower_root.scale = Vector3.ONE * ((1.04 + sin(dt * 6.5) * 0.05) * tail)
	flower_root.rotation_degrees = Vector3(sin(dt * 2.4) * 10.0, sin(dt * 2.0) * 16.0, -72.0 + dt * 42.0)

	pillar.visible = dt < 1.35 and tail > 0.02
	var pa := clampf(1.0 - dt / 1.35, 0.0, 1.0) * 0.44 * tail
	pillar_mat.albedo_color = Color(0.98, 0.66, 0.83, pa)
	pillar.scale = Vector3(0.92 + dt * 0.35, 1.0, 0.92 + dt * 0.35)

	if dt < 0.88:
		var wp := dt / 0.88
		var ewp := _ease_out_cubic(wp)
		ring_pink.visible = true
		ring_pink.scale = Vector3.ONE * (0.72 + ewp * 1.78)
		ring_pink_mat.albedo_color = Color(0.96, 0.45, 0.71, (1.0 - wp) * 0.90)
	else:
		ring_pink.visible = false

	if dt > 0.10 and dt < 0.96:
		var wp2 := (dt - 0.10) / 0.86
		var ewp2 := _ease_out_cubic(wp2)
		ring_gold.visible = true
		ring_gold.scale = Vector3.ONE * (0.65 + ewp2 * 1.65)
		ring_gold_mat.albedo_color = Color(0.99, 0.88, 0.28, (1.0 - wp2) * 0.84)
	else:
		ring_gold.visible = false

	var spread := 0.38 + 0.62 * _ease_out_cubic(dt / 0.42)
	for pd in petals:
		var node: Node3D = pd["node"]
		node.visible = tail > 0.01
		var ang: float = float(pd["phase"]) + dt * float(pd["speed"]) * 0.75
		var r: float = float(pd["rad"]) * spread
		node.position = Vector3(
			cos(ang) * r,
			1.22 + sin(ang) * r * 0.64 + float(pd["yoff"]) * 0.45,
			0.30 + sin(ang * 2.0) * 0.42
		)
		node.rotation = pd["rot"] * (dt + 0.15)
		node.scale = Vector3(0.75, 1.22, 0.24) * tail

	for hd in hearts:
		var node: Node3D = hd["node"]
		node.visible = tail > 0.01
		var ang: float = float(hd["phase"]) - dt * float(hd["speed"]) * 0.65
		var r: float = float(hd["rad"]) * spread
		node.position = Vector3(
			cos(ang) * r,
			1.20 + sin(ang) * r * 0.62 + dt * 0.18,
			0.35 + cos(ang * 2.0) * 0.38
		)
		node.rotation = hd["rot"] * (dt + 0.1)
		node.scale = Vector3.ONE * (0.95 * tail)
