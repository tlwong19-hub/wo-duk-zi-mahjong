extends "res://common/win_base.gd"

var crest_root: Node3D
var bolts_root: Node3D
var ring_violet: MeshInstance3D
var ring_violet_mat: StandardMaterial3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var shards: Array[Dictionary] = []
var bolt_mats: Array[StandardMaterial3D] = []


func _get_seed() -> int:
	return 2026001


func _add_bolt_seg(parent: Node3D, a: Vector3, b: Vector3, thick: float, mat: Material) -> void:
	var diff := b - a
	var mid := (a + b) * 0.5
	var length := diff.length()
	var mi := _add_box(parent, mid, Vector3(thick, length, thick), mat)
	mi.look_at_from_position(mid, b, Vector3.RIGHT if absf(diff.normalized().dot(Vector3.UP)) > 0.92 else Vector3.UP)
	mi.rotate_object_local(Vector3.RIGHT, PI * 0.5)


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.10, 9.8), Vector3(0.0, 1.15, 0.0), 39.0)
	key_light.light_color = Color(0.95, 0.92, 1.0)
	key_light.light_energy = 2.05
	rim_light.light_color = Color(0.75, 0.55, 1.0)
	rim_light.light_energy = 1.55
	add_glint_light(Vector3(-1.6, 3.2, 4.4), Color("C4B5FD"), 2.4)
	add_glint_light(Vector3(1.6, 2.0, 4.2), Color("FDE047"), 2.2)

	var jade_back := _make_mat(Color("047857"), 0.22, 0.24, Color("10B981"), 0.34)
	var ivory_face := _make_mat(Color("FAF8F2"), 0.16, 0.04, Color("FEF3C7"), 0.16)
	var crimson_mark := _make_mat(Color("DC2626"), 0.20, 0.12, Color("EF4444"), 0.38)
	var gold_mat := _make_mat(Color("FDE047"), 0.14, 0.42, Color("FACC15"), 0.65)
	var violet_bolt := _make_mat(Color("F5F3FF"), 0.08, 0.0, Color("A855F7"), 2.0)
	var gold_bolt := _make_mat(Color("FFFBEB"), 0.08, 0.0, Color("FACC15"), 1.9)
	bolt_mats = [violet_bolt, gold_bolt]

	# Royal jade-ivory beveled mahjong tile crest
	crest_root = Node3D.new()
	crest_root.position = Vector3(0.0, 1.12, 0.0)
	world_root.add_child(crest_root)
	_add_box(crest_root, Vector3(0.0, 0.0, -0.22), Vector3(1.62, 2.16, 0.44), jade_back)
	_add_box(crest_root, Vector3(0.0, 0.0, 0.12), Vector3(1.56, 2.10, 0.28), ivory_face)
	# Golden inlay border
	_add_box(crest_root, Vector3(0.0, 1.05, 0.06), Vector3(1.68, 0.09, 0.46), gold_mat)
	_add_box(crest_root, Vector3(0.0, -1.05, 0.06), Vector3(1.68, 0.09, 0.46), gold_mat)
	_add_box(crest_root, Vector3(-0.82, 0.0, 0.06), Vector3(0.09, 2.18, 0.46), gold_mat)
	_add_box(crest_root, Vector3(0.82, 0.0, 0.06), Vector3(0.09, 2.18, 0.46), gold_mat)
	# Recessed crimson-gold diamond emblem (classic HK tile hero)
	_add_box(crest_root, Vector3(0.0, 0.0, 0.28), Vector3(0.76, 0.76, 0.08), crimson_mark, Vector3(0.0, 0.0, 45.0))
	_add_box(crest_root, Vector3(0.0, 0.0, 0.34), Vector3(0.16, 1.12, 0.08), crimson_mark)
	_add_box(crest_root, Vector3(0.0, 0.0, 0.36), Vector3(0.54, 0.16, 0.06), gold_mat)

	# 3 Jagged 3D violet-white & gold lightning bolts striking crest (capped y <= 2.45)
	bolts_root = Node3D.new()
	world_root.add_child(bolts_root)
	var b1 := [Vector3(-1.35, 2.42, 0.45), Vector3(-0.82, 1.92, 0.50), Vector3(-1.05, 1.48, 0.48), Vector3(-0.32, 1.12, 0.42)]
	var b2 := [Vector3(0.15, 2.45, 0.52), Vector3(-0.22, 1.95, 0.55), Vector3(0.28, 1.56, 0.50), Vector3(0.02, 1.14, 0.45)]
	var b3 := [Vector3(1.42, 2.40, 0.44), Vector3(0.92, 1.88, 0.48), Vector3(1.12, 1.42, 0.44), Vector3(0.38, 1.10, 0.40)]
	for i in range(b1.size() - 1):
		_add_bolt_seg(bolts_root, b1[i], b1[i + 1], 0.11, violet_bolt)
		_add_bolt_seg(bolts_root, b2[i], b2[i + 1], 0.14, gold_bolt)
		_add_bolt_seg(bolts_root, b3[i], b3[i + 1], 0.11, violet_bolt)
	bolts_root.visible = false

	# Expanding electric violet & gold shockwave rings
	ring_violet_mat = _make_mat(Color("C084FC"), 0.12, 0.0, Color("9333EA"), 1.75, 0.0, true)
	ring_violet = _add_torus(world_root, Vector3(0.0, 1.12, -0.20), 1.32, 1.46, ring_violet_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_violet.visible = false

	ring_gold_mat = _make_mat(Color("FDE047"), 0.12, 0.0, Color("FACC15"), 1.65, 0.0, true)
	ring_gold = _add_torus(world_root, Vector3(0.0, 1.12, -0.32), 1.14, 1.26, ring_gold_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_gold.visible = false

	# 20 crackling angular violet/gold crystal shards
	var smats := [violet_bolt, gold_mat, _make_mat(Color("A855F7"), 0.14, 0.25, Color("7C3AED"), 1.25)]
	for i in range(20):
		var sh := _add_prism(world_root, Vector3.ZERO, Vector3(0.18, 0.44, 0.16), smats[i % smats.size()])
		sh.visible = false
		var ang := (float(i) / 20.0) * TAU + rng.randf_range(-0.15, 0.15)
		shards.append({
			"node": sh,
			"rad": rng.randf_range(1.85, 3.25),
			"phase": ang,
			"rot": Vector3(rng.randf_range(-9, 9), rng.randf_range(-10, 10), rng.randf_range(-9, 9)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		crest_root.visible = false
		bolts_root.visible = false
		ring_violet.visible = false
		ring_gold.visible = false
		for sd in shards:
			var n: Node3D = sd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var t := float(idx) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	crest_root.visible = true
	set_shadow(Vector3.ZERO, 1.0, 0.7, 0.0)

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		crest_root.scale = Vector3.ONE * lerpf(0.32, 1.06, _ease_out_back(p))
		crest_root.rotation_degrees = Vector3(-10.0 * (1.0 - p), sin(p * PI) * 18.0, 0.0)
		bolts_root.visible = p > 0.72
		ring_violet.visible = false
		ring_gold.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	crest_root.scale = Vector3.ONE * ((1.06 + sin(dt * 8.0) * 0.04) * tail)
	crest_root.rotation_degrees = Vector3(sin(dt * 3.0) * 5.0, sin(dt * 2.2) * 14.0, sin(dt * 9.0) * (1.8 if dt < 0.45 else 0.4))

	# Crackling lightning strikes persist intensely around climax and pulse out
	bolts_root.visible = dt < 0.72 and ((idx % 2 == 0) or dt < 0.25)
	if bolts_root.visible:
		bolt_mats[0].emission_energy_multiplier = 1.6 + absf(sin(t * 28.0)) * 1.4
		bolt_mats[1].emission_energy_multiplier = 1.5 + absf(cos(t * 24.0)) * 1.4

	if dt < 0.86:
		var wp := dt / 0.86
		ring_violet.visible = true
		ring_violet.scale = Vector3.ONE * (0.72 + _ease_out_cubic(wp) * 1.85)
		ring_violet_mat.albedo_color = Color(0.75, 0.52, 0.99, (1.0 - wp) * 0.92)
	else:
		ring_violet.visible = false

	if dt > 0.10 and dt < 0.94:
		var wp2 := (dt - 0.10) / 0.84
		ring_gold.visible = true
		ring_gold.scale = Vector3.ONE * (0.64 + _ease_out_cubic(wp2) * 1.72)
		ring_gold_mat.albedo_color = Color(0.99, 0.88, 0.28, (1.0 - wp2) * 0.88)
	else:
		ring_gold.visible = false

	var spread := 0.38 + 0.62 * _ease_out_cubic(dt / 0.36)
	for sd in shards:
		var node: Node3D = sd["node"]
		node.visible = tail > 0.01
		var ang: float = float(sd["phase"]) + dt * 1.25
		var r: float = float(sd["rad"]) * spread
		node.position = Vector3(
			cos(ang) * r,
			1.12 + sin(ang) * r * 0.68,
			0.25 + cos(ang * 2.0) * 0.40
		)
		node.rotation = sd["rot"] * (dt + 0.12)
		node.scale = Vector3.ONE * tail
