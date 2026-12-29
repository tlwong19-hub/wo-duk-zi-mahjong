extends "res://common/win_base.gd"

var sign_root: Node3D
var tube_mats: Array[StandardMaterial3D] = []
var ring_cyan: MeshInstance3D
var ring_cyan_mat: StandardMaterial3D
var ring_magenta: MeshInstance3D
var ring_magenta_mat: StandardMaterial3D
var shards: Array[Dictionary] = []
var side_bars: Array[MeshInstance3D] = []


func _get_seed() -> int:
	return 8521997


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.05, 9.8), Vector3(0.0, 1.15, 0.0), 39.0)
	key_light.light_color = Color(0.95, 0.90, 1.0)
	key_light.light_energy = 1.95
	rim_light.light_color = Color(0.32, 0.95, 1.0)
	rim_light.light_energy = 1.5
	add_glint_light(Vector3(-1.8, 3.2, 4.4), Color("FF4D94"), 2.3)
	add_glint_light(Vector3(1.8, 2.4, 4.2), Color("22D3EE"), 2.2)

	var frame_dark := _make_mat(Color("1E2433"), 0.28, 0.36)
	var gold_mat := _make_mat(Color("FDE047"), 0.16, 0.42, Color("F59E0B"), 0.65)
	var crimson_tube := _make_mat(Color("FF4D6D"), 0.12, 0.0, Color("FF1744"), 1.65)
	var cyan_tube := _make_mat(Color("67E8F9"), 0.12, 0.0, Color("06B6D4"), 1.65)
	var emerald_tube := _make_mat(Color("6EE7B7"), 0.12, 0.0, Color("10B981"), 1.55)
	var magenta_tube := _make_mat(Color("F472B6"), 0.12, 0.0, Color("EC4899"), 1.55)
	tube_mats = [crimson_tube, cyan_tube, emerald_tube, gold_mat]

	sign_root = Node3D.new()
	sign_root.position = Vector3(0.0, 1.22, 0.0)
	world_root.add_child(sign_root)

	# Retro Mong Kok dark metal signboard backing + gold corner brackets
	_add_box(sign_root, Vector3(0.0, 0.0, -0.18), Vector3(3.18, 1.56, 0.34), frame_dark)
	_add_box(sign_root, Vector3(0.0, 0.84, -0.06), Vector3(3.26, 0.12, 0.20), gold_mat)
	_add_box(sign_root, Vector3(0.0, -0.84, -0.06), Vector3(3.26, 0.12, 0.20), gold_mat)
	_add_box(sign_root, Vector3(-1.62, 0.0, -0.06), Vector3(0.12, 1.68, 0.20), gold_mat)
	_add_box(sign_root, Vector3(1.62, 0.0, -0.06), Vector3(0.12, 1.68, 0.20), gold_mat)

	# Double glowing neon border tubes (outer cyan + inner crimson)
	_add_box(sign_root, Vector3(0.0, 0.68, 0.08), Vector3(2.94, 0.09, 0.10), cyan_tube)
	_add_box(sign_root, Vector3(0.0, -0.68, 0.08), Vector3(2.94, 0.09, 0.10), cyan_tube)
	_add_box(sign_root, Vector3(-1.46, 0.0, 0.08), Vector3(0.09, 1.44, 0.10), cyan_tube)
	_add_box(sign_root, Vector3(1.46, 0.0, 0.08), Vector3(0.09, 1.44, 0.10), cyan_tube)

	_add_box(sign_root, Vector3(0.0, 0.50, 0.12), Vector3(2.58, 0.075, 0.09), crimson_tube)
	_add_box(sign_root, Vector3(0.0, -0.50, 0.12), Vector3(2.58, 0.075, 0.09), crimson_tube)
	_add_box(sign_root, Vector3(-1.26, 0.0, 0.12), Vector3(0.075, 1.08, 0.09), crimson_tube)
	_add_box(sign_root, Vector3(1.26, 0.0, 0.12), Vector3(0.075, 1.08, 0.09), crimson_tube)

	# Central diamond mahjong crest + emerald neon halo
	_add_box(sign_root, Vector3(0.0, 0.0, 0.10), Vector3(0.86, 0.86, 0.12), frame_dark, Vector3(0.0, 0.0, 45.0))
	_add_box(sign_root, Vector3(0.0, 0.0, 0.18), Vector3(0.72, 0.72, 0.08), emerald_tube, Vector3(0.0, 0.0, 45.0))
	_add_box(sign_root, Vector3(0.0, 0.0, 0.24), Vector3(0.42, 0.52, 0.09), _make_mat(Color("FFFDF4"), 0.16, 0.0, Color("FEF3C7"), 0.22))
	_add_box(sign_root, Vector3(0.0, 0.0, 0.30), Vector3(0.18, 0.26, 0.06), crimson_tube)

	# Flanking Hong Kong vertical neon pillar tubes
	for i in range(4):
		var side := -1.0 if i < 2 else 1.0
		var offset := 1.92 if (i % 2 == 0) else 2.22
		var mat := magenta_tube if (i % 2 == 0) else emerald_tube
		var bar := _add_cyl(sign_root, Vector3(side * offset, 0.0, -0.10), 0.065, 0.065, 1.38 if (i % 2 == 0) else 0.96, mat, Vector3.ZERO, 12)
		side_bars.append(bar)

	# Expanding cyan & magenta neon shockwave rings
	ring_cyan_mat = _make_mat(Color("67E8F9"), 0.12, 0.0, Color("06B6D4"), 1.8, 0.0, true)
	ring_cyan = _add_torus(world_root, Vector3(0.0, 1.22, -0.35), 1.48, 1.60, ring_cyan_mat, Vector3(90.0, 0.0, 0.0), 32)
	ring_cyan.visible = false

	ring_magenta_mat = _make_mat(Color("F472B6"), 0.12, 0.0, Color("EC4899"), 1.7, 0.0, true)
	ring_magenta = _add_torus(world_root, Vector3(0.0, 1.22, -0.45), 1.30, 1.40, ring_magenta_mat, Vector3(90.0, 0.0, 0.0), 32)
	ring_magenta.visible = false

	# 20 Neon rain prism shards orbiting/falling outward
	var shard_mats := [cyan_tube, crimson_tube, emerald_tube, magenta_tube, gold_mat]
	for i in range(20):
		var snode := _add_box(world_root, Vector3.ZERO, Vector3(0.09, 0.42, 0.09), shard_mats[i % shard_mats.size()])
		snode.visible = false
		var ang := (float(i) / 20.0) * TAU + rng.randf_range(-0.15, 0.15)
		shards.append({
			"node": snode,
			"rad": rng.randf_range(1.9, 3.25),
			"phase": ang,
			"speed": rng.randf_range(1.2, 2.2),
			"zoff": rng.randf_range(-0.35, 0.55),
			"rot": Vector3(rng.randf_range(-7, 7), rng.randf_range(-8, 8), rng.randf_range(-10, 10)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		sign_root.visible = false
		ring_cyan.visible = false
		ring_magenta.visible = false
		for sd in shards:
			var n: Node3D = sd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var t := float(idx) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	sign_root.visible = true
	set_shadow(Vector3.ZERO, 1.0, 0.7, 0.0)

	# Alternating Hong Kong neon tube flicker waves
	for i in range(tube_mats.size()):
		var pulse := 1.15 + maxf(0.0, sin(t * 11.0 - float(i) * 1.1)) * 1.45
		tube_mats[i].emission_energy_multiplier = pulse * tail

	for i in range(side_bars.size()):
		var bar := side_bars[i]
		bar.position.y = sin(t * 4.5 + float(i) * 0.9) * 0.16

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		sign_root.scale = Vector3.ONE * lerpf(0.28, 1.06, _ease_out_back(p))
		sign_root.rotation_degrees = Vector3(-10.0 * (1.0 - p), sin(p * PI) * 16.0, 0.0)
		ring_cyan.visible = false
		ring_magenta.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	sign_root.scale = Vector3.ONE * (1.02 * (0.96 + sin(dt * 7.5) * 0.04) * tail)
	sign_root.rotation_degrees = Vector3(sin(dt * 2.8) * 5.0, sin(dt * 2.1) * 13.0, sin(dt * 1.7) * 2.5)

	if dt < 0.85:
		var wp := dt / 0.85
		var ewp := _ease_out_cubic(wp)
		ring_cyan.visible = true
		ring_cyan.scale = Vector3.ONE * (0.70 + ewp * 1.75)
		ring_cyan_mat.albedo_color = Color(0.40, 0.91, 0.98, (1.0 - wp) * 0.90)
	else:
		ring_cyan.visible = false

	if dt > 0.12 and dt < 0.98:
		var wp2 := (dt - 0.12) / 0.86
		var ewp2 := _ease_out_cubic(wp2)
		ring_magenta.visible = true
		ring_magenta.scale = Vector3.ONE * (0.68 + ewp2 * 1.65)
		ring_magenta_mat.albedo_color = Color(0.96, 0.45, 0.71, (1.0 - wp2) * 0.86)
	else:
		ring_magenta.visible = false

	var spread := _ease_out_cubic(dt / 0.42)
	for sd in shards:
		var node: Node3D = sd["node"]
		node.visible = tail > 0.01
		var ang: float = float(sd["phase"]) + dt * float(sd["speed"]) * 0.65
		var r: float = float(sd["rad"]) * spread
		node.position = Vector3(
			cos(ang) * r,
			1.22 + sin(ang) * r * 0.68 - dt * 0.25,
			float(sd["zoff"])
		)
		node.rotation = sd["rot"] * (dt + 0.1)
		node.scale = Vector3.ONE * tail
