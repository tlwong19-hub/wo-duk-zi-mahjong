extends "res://common/slam_base.gd"

const IMPACT_FRAME := 5

var hero_root: Node3D
var outer_bubble: MeshInstance3D
var outer_bubble_mat: StandardMaterial3D
var impact_root: Node3D
var ring_pink: MeshInstance3D
var ring_pink_mat: StandardMaterial3D
var ring_sky: MeshInstance3D
var ring_sky_mat: StandardMaterial3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial

var mini_hearts: Array[Dictionary] = []
var bubbles: Array[Dictionary] = []


func _get_seed() -> int:
	return 520131


func _make_heart(parent: Node3D, scale_f: float, mat: Material) -> Node3D:
	var h := Node3D.new()
	h.scale = Vector3.ONE * scale_f
	parent.add_child(h)
	# Two plump upper lobes + tapered lower cone point
	_add_sphere(h, Vector3(-0.34, 0.28, 0.0), 0.42, mat, Vector3(1.0, 1.0, 0.72), 18)
	_add_sphere(h, Vector3(0.34, 0.28, 0.0), 0.42, mat, Vector3(1.0, 1.0, 0.72), 18)
	var bot := _add_prism(h, Vector3(0.0, -0.22, 0.0), Vector3(1.22, 0.96, 0.56), mat, Vector3(0.0, 0.0, 180.0))
	bot.scale = Vector3(1.0, 1.0, 0.85)
	_add_sphere(h, Vector3(0.0, 0.08, 0.0), 0.36, mat, Vector3(1.1, 0.9, 0.74), 14)
	return h


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.95, 9.6), Vector3(0.0, 1.12, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.94, 0.98)
	key_light.light_energy = 1.85
	rim_light.light_color = Color(0.75, 0.92, 1.0)
	rim_light.light_energy = 1.25

	var heart_pink := _make_mat(Color("FF4D94"), 0.12, 0.08, Color("FF1F7A"), 0.32)
	var heart_lav := _make_mat(Color("C084FC"), 0.12, 0.08, Color("A855F7"), 0.26)
	var heart_gold := _make_mat(Color("FDE047"), 0.14, 0.32, Color("FACC15"), 0.34)
	var heart_mats := [heart_pink, heart_lav, heart_gold]

	hero_root = Node3D.new()
	world_root.add_child(hero_root)

	_make_heart(hero_root, 1.15, heart_pink)
	outer_bubble_mat = _make_mat(Color("FBCFE8"), 0.04, 0.18, Color("BAE6FD"), 0.42, 0.38)
	outer_bubble = _add_sphere(hero_root, Vector3(0.0, 0.12, 0.0), 1.38, outer_bubble_mat, Vector3.ONE, 28)

	# Impact props
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.05, 0.25)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("FFE4F1"), 1.75, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.03, 0.0), Vector2(4.0, 3.2), flash_mat)

	ring_pink_mat = _make_mat(Color("F472B6"), 0.15, 0.0, Color("EC4899"), 1.4, 0.0, true)
	ring_pink = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.88, 0.98, ring_pink_mat, Vector3.ZERO, 32)
	ring_pink.visible = false

	ring_sky_mat = _make_mat(Color("BAE6FD"), 0.15, 0.0, Color("38BDF8"), 1.3, 0.0, true)
	ring_sky = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.60, 0.68, ring_sky_mat, Vector3.ZERO, 32)
	ring_sky.visible = false

	# 10 flying glossy mini 3D hearts
	for i in range(10):
		var mh := _make_heart(impact_root, 0.36, heart_mats[i % 3])
		mh.visible = false
		var ang := (float(i) / 10.0) * TAU + rng.randf_range(-0.18, 0.18)
		mini_hearts.append({
			"node": mh,
			"vx": cos(ang) * rng.randf_range(2.4, 5.0),
			"vy": rng.randf_range(3.2, 5.8),
			"vz": sin(ang) * rng.randf_range(1.2, 2.6),
			"rot": Vector3(rng.randf_range(-7, 7), rng.randf_range(-9, 9), rng.randf_range(-7, 7)),
		})

	# 20 iridescent pastel soap bubbles
	var bcols := [Color("FBCFE8"), Color("BAE6FD"), Color("DDD6FE"), Color("FEF08A"), Color("BBF7D0")]
	for i in range(20):
		var bm := _make_mat(bcols[i % bcols.size()], 0.04, 0.18, bcols[i % bcols.size()], 0.42, 0.56)
		var bn := _add_sphere(impact_root, Vector3.ZERO, rng.randf_range(0.16, 0.30), bm, Vector3.ONE, 14)
		bn.visible = false
		var ang := (float(i) / 20.0) * TAU + rng.randf_range(-0.2, 0.2)
		bubbles.append({
			"node": bn,
			"vx": cos(ang) * rng.randf_range(1.8, 5.2),
			"vy": rng.randf_range(2.2, 5.6),
			"vz": sin(ang) * rng.randf_range(1.2, 2.8),
			"phase": rng.randf() * TAU,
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
		hero_root.position = Vector3(0.0, lerpf(2.65, 1.15, ep), 0.22)
		hero_root.rotation_degrees = Vector3(0.0, sin(p * PI) * 16.0, lerpf(-10.0, 6.0, ep))
		hero_root.scale = Vector3.ONE * lerpf(0.86, 1.08, p)
		outer_bubble.visible = true
		outer_bubble.scale = Vector3.ONE
		impact_root.visible = false
		set_shadow(Vector3(0.0, 0.0, 0.25), 0.65 + ep * 0.85, 0.50 + ep * 0.55, 0.08 + ep * 0.30)
		return

	var dt := float(idx - IMPACT_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 30.0) / 10.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == IMPACT_FRAME:
		hero_root.position = Vector3(0.0, 0.92, 0.22)
		hero_root.rotation_degrees = Vector3(0.0, 0.0, 0.0)
		hero_root.scale = Vector3(1.38, 0.64, 1.32)
		outer_bubble.visible = true
		outer_bubble.scale = Vector3.ONE * 1.25
		outer_bubble_mat.albedo_color = Color(0.98, 0.81, 0.91, 0.26)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.55, 1.12, 0.44)
	elif idx <= 16:
		outer_bubble.visible = false
		var rp := float(idx - IMPACT_FRAME) / 11.0
		var wobble := sin(rp * PI * 3.0) * (1.0 - rp)
		hero_root.position = Vector3(0.0, 1.0 + sin(rp * PI) * 0.46, 0.22)
		hero_root.rotation_degrees = Vector3(0.0, rp * 35.0, wobble * 14.0)
		var sy := 1.0 + wobble * 0.36
		var sxz := 1.0 / sqrt(maxf(sy, 0.6))
		hero_root.scale = Vector3(sxz, sy, sxz) * 1.05
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.3 - rp * 0.2, 0.95 - rp * 0.15, 0.34 - rp * 0.14)
	else:
		outer_bubble.visible = false
		var ep := clampf(float(idx - 17) / 21.0, 0.0, 1.0)
		var fsc := maxf(0.01, 1.0 - maxf(0.0, ep - 0.35) / 0.65)
		hero_root.position = Vector3(0.0, 1.12 + ep * 1.65, 0.22)
		hero_root.rotation_degrees = Vector3(0.0, 35.0 + ep * 70.0, 0.0)
		hero_root.scale = Vector3.ONE * (1.05 * fsc)
		set_shadow(Vector3(0.0, 0.0, 0.25), 0.9 * fsc, 0.7 * fsc, maxf(0.0, 0.18 * (1.0 - ep)))
		if ep >= 0.98:
			hero_root.visible = false

	if dt < 0.20:
		var fp := dt / 0.20
		flash_plane.visible = true
		flash_plane.scale = Vector3(0.95 + fp * 1.35, 1.0, 0.78 + fp * 1.1)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.80)
	else:
		flash_plane.visible = false

	if dt < 0.48:
		var wp := dt / 0.48
		var ewp := _ease_out_cubic(wp)
		ring_pink.visible = true
		ring_pink.scale = Vector3(0.88 + ewp * 3.1, 0.25, 0.88 + ewp * 2.4)
		ring_pink_mat.albedo_color = Color(0.96, 0.45, 0.71, (1.0 - wp) * 0.90)
		ring_sky.visible = true
		ring_sky.scale = Vector3(0.66 + ewp * 2.4, 0.25, 0.66 + ewp * 1.9)
		ring_sky_mat.albedo_color = Color(0.73, 0.90, 0.99, (1.0 - wp) * 0.88)
	else:
		ring_pink.visible = false
		ring_sky.visible = false

	var bt := dt + 0.10
	for mh in mini_hearts:
		var node: Node3D = mh["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(mh["vx"]) * bt, maxf(-0.2, 0.65 + float(mh["vy"]) * bt - 4.2 * bt * bt), float(mh["vz"]) * bt)
		node.rotation = mh["rot"] * bt
		node.scale = Vector3.ONE * (0.36 * tail)

	for bd in bubbles:
		var node: Node3D = bd["node"]
		var bf := clampf(1.0 - maxf(0.0, (dt - 0.50) / 0.62), 0.0, 1.0)
		node.visible = bf > 0.02
		var wobble_x := sin(dt * 7.0 + float(bd["phase"])) * 0.22
		node.position = Vector3(float(bd["vx"]) * bt + wobble_x, 0.55 + float(bd["vy"]) * bt * 0.66 - 1.5 * bt * bt, float(bd["vz"]) * bt)
		node.scale = Vector3.ONE * bf
