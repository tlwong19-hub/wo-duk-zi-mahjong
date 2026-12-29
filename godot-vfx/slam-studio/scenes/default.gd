extends "res://common/slam_base.gd"

const IMPACT_FRAME := 5

var hero_root: Node3D
var impact_root: Node3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var ring_jade: MeshInstance3D
var ring_jade_mat: StandardMaterial3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial

var flying_tiles: Array[Dictionary] = []
var chips: Array[Dictionary] = []


func _get_seed() -> int:
	return 100001


func _make_mj_tile(parent: Node3D, scale_f: float, glyph_mat: Material, ivory_mat: Material, jade_mat: Material, mid_mat: Material) -> Node3D:
	var t := Node3D.new()
	t.scale = Vector3.ONE * scale_f
	parent.add_child(t)
	# Jade back shell + pearlescent mid sandwich + ivory face
	_add_box(t, Vector3(0.0, 0.0, -0.14), Vector3(0.68, 0.92, 0.14), jade_mat)
	_add_box(t, Vector3(0.0, 0.0, -0.02), Vector3(0.68, 0.92, 0.12), mid_mat)
	_add_box(t, Vector3(0.0, 0.0, 0.09), Vector3(0.67, 0.91, 0.12), ivory_mat)
	# Classic engraved center emblem (red dragon / green / sapphire dot)
	_add_box(t, Vector3(0.0, 0.0, 0.16), Vector3(0.28, 0.42, 0.03), glyph_mat)
	_add_box(t, Vector3(0.0, 0.0, 0.165), Vector3(0.42, 0.14, 0.025), glyph_mat)
	return t


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 3.05, 9.6), Vector3(0.0, 1.05, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.95, 0.85)
	key_light.light_energy = 1.9

	var ivory_mat := _make_mat(Color("FFFDF5"), 0.24, 0.02, Color("FFF8E1"), 0.12)
	var mid_mat := _make_mat(Color("E2F4EA"), 0.28, 0.02)
	var jade_mat := _make_mat(Color("15803D"), 0.20, 0.12, Color("10B981"), 0.12)
	var red_mat := _make_mat(Color("DC2626"), 0.26, 0.04)
	var green_mat := _make_mat(Color("059669"), 0.26, 0.04)
	var blue_mat := _make_mat(Color("1D4ED8"), 0.26, 0.04)
	var gold_mat := _make_mat(Color("FACC15"), 0.20, 0.38, Color("F59E0B"), 0.38)
	var glyph_mats := [red_mat, green_mat, blue_mat]

	# Hero fanned cluster of 3 classic Cantonese mahjong tiles
	hero_root = Node3D.new()
	world_root.add_child(hero_root)

	var t_left := _make_mj_tile(hero_root, 1.25, green_mat, ivory_mat, jade_mat, mid_mat)
	t_left.position = Vector3(-0.78, 0.72, -0.06)
	t_left.rotation_degrees = Vector3(-12.0, 12.0, 18.0)

	var t_mid := _make_mj_tile(hero_root, 1.38, red_mat, ivory_mat, jade_mat, mid_mat)
	t_mid.position = Vector3(0.0, 0.82, 0.16)
	t_mid.rotation_degrees = Vector3(-8.0, 0.0, -2.0)

	var t_right := _make_mj_tile(hero_root, 1.25, blue_mat, ivory_mat, jade_mat, mid_mat)
	t_right.position = Vector3(0.78, 0.72, -0.06)
	t_right.rotation_degrees = Vector3(-12.0, -12.0, -18.0)

	# Impact burst root
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.05, 0.25)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("FFF5C8"), 1.75, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.03, 0.0), Vector2(4.0, 3.2), flash_mat)

	ring_gold_mat = _make_mat(Color("FDE047"), 0.16, 0.0, Color("FACC15"), 1.5, 0.0, true)
	ring_gold = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.90, 0.99, ring_gold_mat, Vector3.ZERO, 32)
	ring_gold.visible = false

	ring_jade_mat = _make_mat(Color("6EE7B7"), 0.16, 0.0, Color("10B981"), 1.2, 0.0, true)
	ring_jade = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.62, 0.69, ring_jade_mat, Vector3.ZERO, 32)
	ring_jade.visible = false

	# 12 tumbling 3D mahjong tiles flying outward
	for i in range(12):
		var ft := _make_mj_tile(impact_root, rng.randf_range(0.46, 0.62), glyph_mats[i % 3], ivory_mat, jade_mat, mid_mat)
		ft.visible = false
		var ang := (float(i) / 12.0) * TAU + rng.randf_range(-0.18, 0.18)
		flying_tiles.append({
			"node": ft,
			"vx": cos(ang) * rng.randf_range(2.6, 5.1),
			"vy": rng.randf_range(3.6, 6.0),
			"vz": sin(ang) * rng.randf_range(1.4, 2.8),
			"rot": Vector3(rng.randf_range(-10, 10), rng.randf_range(-10, 10), rng.randf_range(-10, 10)),
		})

	# 14 warm gold & ivory wood chips/sparks
	for i in range(14):
		var cm := gold_mat if i % 2 == 0 else ivory_mat
		var ch := _add_box(impact_root, Vector3.ZERO, Vector3(0.15, 0.11, 0.14), cm)
		ch.visible = false
		var ang := (float(i) / 14.0) * TAU + 0.25
		chips.append({
			"node": ch,
			"vx": cos(ang) * rng.randf_range(2.2, 5.5),
			"vy": rng.randf_range(2.8, 5.5),
			"vz": sin(ang) * rng.randf_range(1.2, 2.6),
			"rot": Vector3(rng.randf_range(-12, 12), rng.randf_range(-12, 12), rng.randf_range(-12, 12)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		hero_root.visible = false
		impact_root.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	hero_root.visible = true

	if idx < IMPACT_FRAME:
		var p := float(idx) / float(IMPACT_FRAME)
		var ep := _ease_in_quad(p)
		hero_root.position = Vector3(0.0, lerpf(2.6, 0.15, ep), 0.22)
		hero_root.rotation_degrees = Vector3(lerpf(-20.0, -4.0, ep), 0.0, 0.0)
		hero_root.scale = Vector3.ONE * lerpf(0.92, 1.08, p)
		impact_root.visible = false
		set_shadow(Vector3(0.0, 0.0, 0.25), 0.75 + ep * 0.85, 0.50 + ep * 0.55, 0.10 + ep * 0.34)
		return

	var dt := float(idx - IMPACT_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 30.0) / 10.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == IMPACT_FRAME:
		hero_root.position = Vector3(0.0, 0.02, 0.22)
		hero_root.rotation_degrees = Vector3(-18.0, 0.0, 0.0)
		hero_root.scale = Vector3(1.28, 0.74, 1.22)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.60, 1.10, 0.50)
	elif idx <= 17:
		var rp := float(idx - IMPACT_FRAME) / 12.0
		var hop := sin(rp * PI) * 0.42
		hero_root.position = Vector3(0.0, hop, 0.22)
		hero_root.rotation_degrees = Vector3(lerpf(-16.0, 6.0, rp), sin(rp * PI) * 10.0, sin(rp * PI * 2.0) * 6.0)
		var sc := lerpf(1.18, 1.0, _ease_out_cubic(rp))
		hero_root.scale = Vector3(sc, lerpf(0.82, 1.04, hop * 1.8), sc)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.45 - hop * 0.35, 1.0 - hop * 0.2, 0.40 - rp * 0.14)
	else:
		var ep := clampf(float(idx - 18) / 21.0, 0.0, 1.0)
		var fsc := maxf(0.01, 1.0 - maxf(0.0, ep - 0.45) / 0.55)
		hero_root.position = Vector3(0.0, ep * 0.85, 0.22)
		hero_root.rotation_degrees = Vector3(6.0 + ep * 16.0, ep * 18.0, 0.0)
		hero_root.scale = Vector3.ONE * fsc
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.15 * fsc, 0.8 * fsc, maxf(0.0, 0.22 * (1.0 - ep)))
		if ep >= 0.98:
			hero_root.visible = false

	if dt < 0.20:
		var fp := dt / 0.20
		flash_plane.visible = true
		flash_plane.scale = Vector3(0.95 + fp * 1.4, 1.0, 0.78 + fp * 1.1)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.86)
	else:
		flash_plane.visible = false

	if dt < 0.48:
		var wp := dt / 0.48
		var ewp := _ease_out_cubic(wp)
		ring_gold.visible = true
		ring_gold.scale = Vector3(0.88 + ewp * 3.1, 0.25, 0.88 + ewp * 2.4)
		ring_gold_mat.albedo_color = Color(0.99, 0.88, 0.28, (1.0 - wp) * 0.92)
		ring_jade.visible = true
		ring_jade.scale = Vector3(0.66 + ewp * 2.4, 0.25, 0.66 + ewp * 1.9)
		ring_jade_mat.albedo_color = Color(0.43, 0.91, 0.72, (1.0 - wp) * 0.88)
	else:
		ring_gold.visible = false
		ring_jade.visible = false

	var bt := dt + 0.10
	for ft in flying_tiles:
		var node: Node3D = ft["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(ft["vx"]) * bt, maxf(-0.3, 0.45 + float(ft["vy"]) * bt - 4.9 * bt * bt), float(ft["vz"]) * bt)
		node.rotation = ft["rot"] * bt
		node.scale = Vector3.ONE * tail

	for ch in chips:
		var node: Node3D = ch["node"]
		var cf := clampf(1.0 - dt / 0.76, 0.0, 1.0)
		node.visible = cf > 0.02
		node.position = Vector3(float(ch["vx"]) * bt, maxf(0.05, 0.35 + float(ch["vy"]) * bt - 4.5 * bt * bt), float(ch["vz"]) * bt)
		node.rotation = ch["rot"] * bt
		node.scale = Vector3.ONE * cf
