extends "res://common/slam_base.gd"

const IMPACT_FRAME := 5

var stack_root: Node3D
var left_chips_root: Node3D
var right_chips_root: Node3D
var impact_root: Node3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var ring_crimson: MeshInstance3D
var ring_crimson_mat: StandardMaterial3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial

var coins: Array[Dictionary] = []
var flying_chips: Array[Dictionary] = []
var sparks: Array[Dictionary] = []


func _get_seed() -> int:
	return 888999


func _add_gold_bar(parent: Node3D, pos: Vector3, gold_body: Material, gold_top: Material, rot_deg: Vector3 = Vector3.ZERO) -> Node3D:
	var bar := Node3D.new()
	bar.position = pos
	bar.rotation_degrees = rot_deg
	parent.add_child(bar)
	# Trapezoidal bullion base + gleaming beveled top plaque
	_add_box(bar, Vector3(0.0, 0.0, 0.0), Vector3(1.52, 0.34, 0.72), gold_body)
	_add_box(bar, Vector3(0.0, 0.22, 0.0), Vector3(1.30, 0.14, 0.56), gold_top)
	# Embossed 24K stamp rim
	_add_box(bar, Vector3(-0.28, 0.30, 0.0), Vector3(0.28, 0.03, 0.28), gold_body)
	_add_box(bar, Vector3(0.28, 0.30, 0.0), Vector3(0.28, 0.03, 0.28), gold_body)
	return bar


func _add_chip(parent: Node3D, pos: Vector3, chip_mat: Material, white_mat: Material, gold_mat: Material, radius: float = 0.36) -> Node3D:
	var cn := Node3D.new()
	cn.position = pos
	parent.add_child(cn)
	_add_cyl(cn, Vector3.ZERO, radius, radius, 0.09, chip_mat, Vector3.ZERO, 20)
	_add_torus(cn, Vector3.ZERO, radius * 0.66, radius * 0.74, gold_mat, Vector3.ZERO, 20)
	for i in range(6):
		var a := float(i) * (TAU / 6.0)
		_add_box(cn, Vector3(cos(a) * radius * 0.92, 0.0, sin(a) * radius * 0.92), Vector3(0.09, 0.095, 0.11), white_mat, Vector3(0.0, -rad_to_deg(a), 0.0))
	return cn


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 3.15, 9.6), Vector3(0.0, 1.05, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.95, 0.80)
	key_light.light_energy = 2.25
	rim_light.light_color = Color(1.0, 0.88, 0.55)
	rim_light.light_energy = 1.45

	var glint := OmniLight3D.new()
	glint.position = Vector3(-1.8, 3.8, 4.2)
	glint.light_color = Color("FFF2B2")
	glint.light_energy = 2.8
	glint.omni_range = 12.0
	world_root.add_child(glint)

	var gold_body := _make_mat(Color("FFC933"), 0.22, 0.40, Color("F59E0B"), 0.48)
	var gold_top := _make_mat(Color("FFF18E"), 0.12, 0.44, Color("FDE047"), 0.72)
	var chip_red := _make_mat(Color("DC2626"), 0.22, 0.12)
	var chip_green := _make_mat(Color("0D9488"), 0.22, 0.12)
	var chip_blue := _make_mat(Color("2563EB"), 0.22, 0.12)
	var chip_black := _make_mat(Color("27272A"), 0.18, 0.22)
	var white_mat := _make_mat(Color("F8FAFC"), 0.26, 0.04)

	# Heavy 24K Gold Bullion Pyramid (3 chunky ingots)
	stack_root = Node3D.new()
	world_root.add_child(stack_root)
	_add_gold_bar(stack_root, Vector3(0.0, 0.18, -0.34), gold_body, gold_top, Vector3(0, 6, 0))
	_add_gold_bar(stack_root, Vector3(0.0, 0.18, 0.44), gold_body, gold_top, Vector3(0, -6, 0))
	_add_gold_bar(stack_root, Vector3(0.0, 0.62, 0.05), gold_body, gold_top, Vector3(0, 2, 0))

	# Flanking Macau VIP chip stacks
	var chip_mats := [chip_red, chip_green, chip_blue, chip_black]
	left_chips_root = Node3D.new()
	world_root.add_child(left_chips_root)
	for i in range(6):
		_add_chip(left_chips_root, Vector3(0.0, 0.05 + float(i) * 0.095, 0.0), chip_mats[i % 4], white_mat, gold_top, 0.38)

	right_chips_root = Node3D.new()
	world_root.add_child(right_chips_root)
	for i in range(6):
		_add_chip(right_chips_root, Vector3(0.0, 0.05 + float(i) * 0.095, 0.0), chip_mats[(i + 2) % 4], white_mat, gold_top, 0.38)

	# Impact props root
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.05, 0.25)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("FFF5BF"), 1.65, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.03, 0.0), Vector2(4.2, 3.2), flash_mat)

	ring_gold_mat = _make_mat(Color("FFE67A"), 0.12, 0.0, Color("FACC15"), 1.6, 0.0, true)
	ring_gold = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.90, 0.99, ring_gold_mat, Vector3.ZERO, 32)
	ring_gold.visible = false

	ring_crimson_mat = _make_mat(Color("FB7185"), 0.15, 0.0, Color("E11D48"), 1.4, 0.0, true)
	ring_crimson = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.62, 0.69, ring_crimson_mat, Vector3.ZERO, 32)
	ring_crimson.visible = false

	# 16 Spinning metallic 3D gold coins
	for i in range(16):
		var cn := _add_cyl(impact_root, Vector3.ZERO, 0.22, 0.22, 0.055, gold_top, Vector3(90, 0, 0), 16)
		cn.visible = false
		var ang := (float(i) / 16.0) * TAU + rng.randf_range(-0.18, 0.18)
		coins.append({
			"node": cn,
			"vx": cos(ang) * rng.randf_range(2.4, 5.2),
			"vy": rng.randf_range(3.8, 6.4),
			"vz": sin(ang) * rng.randf_range(1.4, 2.8),
			"rot": Vector3(rng.randf_range(-12, 12), rng.randf_range(-12, 12), rng.randf_range(-12, 12)),
		})

	# 10 Tumbling Macau casino chips
	for i in range(10):
		var ch := _add_chip(impact_root, Vector3.ZERO, chip_mats[i % 4], white_mat, gold_top, 0.30)
		ch.visible = false
		var ang := (float(i) / 10.0) * TAU + 0.32
		flying_chips.append({
			"node": ch,
			"vx": cos(ang) * rng.randf_range(2.8, 5.0),
			"vy": rng.randf_range(3.2, 5.6),
			"vz": sin(ang) * rng.randf_range(1.5, 2.8),
			"rot": Vector3(rng.randf_range(-10, 10), rng.randf_range(-11, 11), rng.randf_range(-10, 10)),
		})

	# 16 Crisp 3D golden diamond sparks
	var sp_mat := _make_mat(Color("FFF6C2"), 0.1, 0.0, Color("FACC15"), 2.4, 0.95, true)
	for i in range(16):
		var sp := _add_box(impact_root, Vector3.ZERO, Vector3(0.14, 0.14, 0.14), sp_mat, Vector3(45, 45, 0))
		sp.visible = false
		var ang := (float(i) / 16.0) * TAU + 0.15
		sparks.append({
			"node": sp,
			"vx": cos(ang) * rng.randf_range(2.2, 5.8),
			"vy": rng.randf_range(2.6, 5.8),
			"vz": sin(ang) * rng.randf_range(1.2, 2.8),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		stack_root.visible = false
		left_chips_root.visible = false
		right_chips_root.visible = false
		impact_root.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	stack_root.visible = true
	left_chips_root.visible = true
	right_chips_root.visible = true

	if idx < IMPACT_FRAME:
		var p := float(idx) / float(IMPACT_FRAME)
		var ep := _ease_in_quad(p)
		stack_root.position = Vector3(0.0, lerpf(2.75, 0.25, ep), 0.22)
		stack_root.rotation_degrees = Vector3(lerpf(-18.0, 0.0, ep), 18.0, lerpf(10.0, 0.0, ep))
		stack_root.scale = Vector3.ONE * lerpf(0.92, 1.08, p)
		left_chips_root.position = Vector3(-1.35, lerpf(2.35, 0.22, ep), 0.35)
		left_chips_root.rotation_degrees = Vector3(0.0, 0.0, lerpf(-16.0, 0.0, ep))
		right_chips_root.position = Vector3(1.35, lerpf(2.45, 0.22, ep), 0.18)
		right_chips_root.rotation_degrees = Vector3(0.0, 0.0, lerpf(16.0, 0.0, ep))
		impact_root.visible = false
		set_shadow(Vector3(0.0, 0.0, 0.25), 0.7 + ep * 0.9, 0.5 + ep * 0.6, 0.10 + ep * 0.36)
		return

	var dt := float(idx - IMPACT_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 30.0) / 10.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == IMPACT_FRAME:
		stack_root.position = Vector3(0.0, 0.0, 0.22)
		stack_root.rotation_degrees = Vector3(0.0, 18.0, 0.0)
		stack_root.scale = Vector3(1.22, 0.78, 1.18)
		left_chips_root.position = Vector3(-1.42, 0.0, 0.35)
		right_chips_root.position = Vector3(1.42, 0.0, 0.18)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.65, 1.12, 0.52)
	elif idx <= 19:
		var rp := float(idx - IMPACT_FRAME) / 14.0
		var hop := sin(rp * PI) * 0.32
		stack_root.position = Vector3(0.0, hop, 0.22)
		stack_root.rotation_degrees = Vector3(0.0, 18.0 + rp * 18.0, sin(rp * PI * 2.0) * 6.0)
		stack_root.scale = Vector3.ONE * lerpf(1.14, 1.0, _ease_out_cubic(rp))
		left_chips_root.position = Vector3(-1.42 - rp * 1.15, hop * 1.4, 0.35)
		left_chips_root.rotation_degrees = Vector3(0.0, rp * 40.0, rp * 32.0)
		right_chips_root.position = Vector3(1.42 + rp * 1.15, hop * 1.4, 0.18)
		right_chips_root.rotation_degrees = Vector3(0.0, -rp * 40.0, -rp * 32.0)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.55 - rp * 0.2, 1.05 - rp * 0.15, 0.44 - rp * 0.16)
	else:
		var ep := clampf(float(idx - 20) / 19.0, 0.0, 1.0)
		var fsc := maxf(0.01, 1.0 - maxf(0.0, ep - 0.35) / 0.65)
		stack_root.position = Vector3(0.0, ep * 0.55, 0.22)
		stack_root.rotation_degrees = Vector3(0.0, 36.0 + ep * 32.0, 0.0)
		stack_root.scale = Vector3.ONE * fsc
		left_chips_root.position = Vector3(-2.57 - ep * 2.2, 0.12 + sin(ep * PI) * 0.45, 0.35)
		left_chips_root.scale = Vector3.ONE * fsc
		right_chips_root.position = Vector3(2.57 + ep * 2.2, 0.12 + sin(ep * PI) * 0.45, 0.18)
		right_chips_root.scale = Vector3.ONE * fsc
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.25 * fsc, 0.9 * fsc, maxf(0.0, 0.26 * (1.0 - ep)))
		if ep >= 0.98:
			stack_root.visible = false
			left_chips_root.visible = false
			right_chips_root.visible = false

	# Flash & twin rings
	if dt < 0.22:
		var fp := dt / 0.22
		flash_plane.visible = true
		flash_plane.scale = Vector3(1.0 + fp * 1.45, 1.0, 0.8 + fp * 1.15)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.90)
	else:
		flash_plane.visible = false

	if dt < 0.50:
		var wp := dt / 0.50
		var ewp := _ease_out_cubic(wp)
		ring_gold.visible = true
		ring_gold.scale = Vector3(0.9 + ewp * 3.1, 0.25, 0.9 + ewp * 2.4)
		ring_gold_mat.albedo_color = Color(1.0, 0.90, 0.42, (1.0 - wp) * 0.94)
		ring_crimson.visible = true
		ring_crimson.scale = Vector3(0.66 + ewp * 2.4, 0.25, 0.66 + ewp * 1.9)
		ring_crimson_mat.albedo_color = Color(0.98, 0.35, 0.45, (1.0 - wp) * 0.88)
	else:
		ring_gold.visible = false
		ring_crimson.visible = false

	var bt := dt + 0.08
	for cn in coins:
		var node: Node3D = cn["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(cn["vx"]) * bt, maxf(-0.3, 0.42 + float(cn["vy"]) * bt - 4.9 * bt * bt), float(cn["vz"]) * bt)
		node.rotation = cn["rot"] * bt
		node.scale = Vector3.ONE * tail

	for ch in flying_chips:
		var node: Node3D = ch["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(ch["vx"]) * bt, maxf(-0.3, 0.38 + float(ch["vy"]) * bt - 4.9 * bt * bt), float(ch["vz"]) * bt)
		node.rotation = ch["rot"] * bt
		node.scale = Vector3.ONE * tail

	for sp in sparks:
		var node: Node3D = sp["node"]
		var sf := clampf(1.0 - dt / 0.72, 0.0, 1.0)
		node.visible = sf > 0.02
		node.position = Vector3(float(sp["vx"]) * bt, maxf(0.05, 0.35 + float(sp["vy"]) * bt - 3.6 * bt * bt), float(sp["vz"]) * bt)
		node.rotation_degrees = Vector3(45.0, dt * 180.0, 45.0)
		node.scale = Vector3.ONE * sf
