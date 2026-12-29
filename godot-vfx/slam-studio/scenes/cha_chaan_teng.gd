extends "res://common/slam_base.gd"

const IMPACT_FRAME := 5

var bun_root: Node3D
var glass_root: Node3D
var impact_root: Node3D
var splash_ring: MeshInstance3D
var splash_ring_mat: StandardMaterial3D
var tea_ring: MeshInstance3D
var tea_ring_mat: StandardMaterial3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial

var ice_cubes: Array[Dictionary] = []
var lemon_slices: Array[Dictionary] = []
var tea_drops: Array[Dictionary] = []
var crumbs: Array[Dictionary] = []


func _get_seed() -> int:
	return 852002


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 3.0, 9.5), Vector3(0.0, 1.05, 0.0), 39.0)

	# === HK Crispy Pineapple Bun with Thick Butter (菠蘿油) ===
	bun_root = Node3D.new()
	world_root.add_child(bun_root)

	var bun_base_mat := _make_mat(Color("E2A152"), 0.62, 0.0)
	var crust_top_mat := _make_mat(Color("C86E1D"), 0.50, 0.02)
	var lattice_mat := _make_mat(Color("F4BC5C"), 0.44, 0.02)
	var butter_mat := _make_mat(Color("FFF192"), 0.18, 0.02, Color("FFE966"), 0.12)

	# Lower toasted bun half
	_add_sphere(bun_root, Vector3(0.0, 0.24, 0.0), 0.78, bun_base_mat, Vector3(1.08, 0.46, 1.02), 24)
	# Thick chunky protruding butter slab right in the middle!
	_add_box(bun_root, Vector3(0.06, 0.45, 0.18), Vector3(1.16, 0.22, 1.05), butter_mat, Vector3(4.0, 18.0, -3.0))
	# Upper domed golden-brown crispy pineapple crust
	_add_sphere(bun_root, Vector3(0.0, 0.68, 0.0), 0.80, crust_top_mat, Vector3(1.06, 0.56, 1.00), 24)
	# Crisscross diamond cookie-crust lattice ridges on top dome
	for angle_y in [-42.0, 42.0]:
		for off in [-0.36, 0.0, 0.36]:
			var ridge := _add_capsule(bun_root, Vector3(off * cos(deg_to_rad(angle_y)), 1.04 - absf(off) * 0.22, off * sin(deg_to_rad(angle_y))), 0.065, 1.12, lattice_mat, Vector3(0.0, angle_y, 90.0), 12)
			ridge.scale = Vector3(1.0, 1.0, 0.8)

	# === HK Iced Lemon Tea Tall Glass (凍檸茶) ===
	glass_root = Node3D.new()
	world_root.add_child(glass_root)

	var glass_mat := _make_mat(Color("E6F7FF"), 0.08, 0.15, Color("AEE0FF"), 0.18, 0.36)
	var tea_mat := _make_mat(Color("A83C06"), 0.14, 0.05, Color("D95E10"), 0.22, 0.84)
	var foam_mat := _make_mat(Color("FDE8BE"), 0.35, 0.0, Color.BLACK, 0.0, 0.78)
	var straw_red := _make_mat(Color("E11D48"), 0.25, 0.05)
	var straw_white := _make_mat(Color("FFFFFF"), 0.25, 0.05)
	var ice_mat := _make_mat(Color("CFEFFF"), 0.08, 0.10, Color("8CD6FF"), 0.32, 0.72)
	var rind_mat := _make_mat(Color("FACC15"), 0.28, 0.02)
	var pulp_mat := _make_mat(Color("FEF08A"), 0.20, 0.0, Color("FDE047"), 0.15)
	var white_pith := _make_mat(Color("FFFDF0"), 0.40, 0.0)

	# Glass base & tall clear cylinder
	_add_cyl(glass_root, Vector3(0.0, 0.08, 0.0), 0.44, 0.38, 0.18, glass_mat, Vector3.ZERO, 24)
	_add_cyl(glass_root, Vector3(0.0, 0.88, 0.0), 0.56, 0.42, 1.56, glass_mat, Vector3.ZERO, 24)
	# Amber Ceylon tea inside
	_add_cyl(glass_root, Vector3(0.0, 0.78, 0.0), 0.49, 0.38, 1.24, tea_mat, Vector3.ZERO, 20)
	_add_cyl(glass_root, Vector3(0.0, 1.40, 0.0), 0.49, 0.49, 0.06, foam_mat, Vector3.ZERO, 20)
	# Glass rim highlight ring
	_add_torus(glass_root, Vector3(0.0, 1.66, 0.0), 0.52, 0.58, glass_mat, Vector3.ZERO, 24)
	# Internal floating ice cubes
	for p in [Vector3(-0.16, 1.18, 0.10), Vector3(0.18, 1.10, -0.06), Vector3(0.02, 0.85, 0.14)]:
		_add_box(glass_root, p, Vector3(0.28, 0.28, 0.28), ice_mat, Vector3(22, 34, 16))
	# Red-white striped drinking straw
	for s in range(6):
		var sm := straw_red if s % 2 == 0 else straw_white
		_add_cyl(glass_root, Vector3(0.22 + float(s) * 0.04, 1.26 + float(s) * 0.20, 0.02), 0.042, 0.042, 0.22, sm, Vector3(0, 0, -14), 10)
	# Signature lemon slice perched on rim
	var rim_lem := Node3D.new()
	rim_lem.position = Vector3(-0.48, 1.66, 0.10)
	rim_lem.rotation_degrees = Vector3(22, 16, 48)
	_add_cyl(rim_lem, Vector3.ZERO, 0.34, 0.34, 0.07, rind_mat, Vector3(90, 0, 0), 20)
	_add_cyl(rim_lem, Vector3(0, 0, 0.004), 0.29, 0.29, 0.075, white_pith, Vector3(90, 0, 0), 20)
	_add_cyl(rim_lem, Vector3(0, 0, 0.008), 0.25, 0.25, 0.08, pulp_mat, Vector3(90, 0, 0), 20)
	glass_root.add_child(rim_lem)

	# === Impact Burst Props ===
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.05, 0.25)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("FFF8DC"), 1.8, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.03, 0.0), Vector2(3.8, 3.0), flash_mat)

	splash_ring_mat = _make_mat(Color("DDF5FF"), 0.15, 0.0, Color("7DD3FC"), 1.4, 0.0, true)
	splash_ring = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.90, 0.99, splash_ring_mat, Vector3.ZERO, 32)
	splash_ring.visible = false

	tea_ring_mat = _make_mat(Color("FDBA74"), 0.20, 0.0, Color("EA580C"), 1.2, 0.0, true)
	tea_ring = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.62, 0.69, tea_ring_mat, Vector3.ZERO, 32)
	tea_ring.visible = false

	# 12 Translucent icy-blue crystal ice cubes exploding
	for i in range(12):
		var sz := rng.randf_range(0.24, 0.38)
		var ic := _add_box(impact_root, Vector3.ZERO, Vector3(sz, sz, sz), ice_mat)
		ic.visible = false
		var ang := (float(i) / 12.0) * TAU + rng.randf_range(-0.2, 0.2)
		ice_cubes.append({
			"node": ic,
			"vx": cos(ang) * rng.randf_range(2.6, 5.2),
			"vy": rng.randf_range(3.6, 6.0),
			"vz": sin(ang) * rng.randf_range(1.6, 3.0),
			"rot": Vector3(rng.randf_range(-10, 10), rng.randf_range(-10, 10), rng.randf_range(-10, 10)),
		})

	# 6 Vivid 3D lemon slices
	for i in range(6):
		var ln := Node3D.new()
		_add_cyl(ln, Vector3.ZERO, 0.30, 0.30, 0.06, rind_mat, Vector3(90, 0, 0), 18)
		_add_cyl(ln, Vector3(0, 0, 0.004), 0.25, 0.25, 0.066, white_pith, Vector3(90, 0, 0), 18)
		_add_cyl(ln, Vector3(0, 0, 0.008), 0.21, 0.21, 0.072, pulp_mat, Vector3(90, 0, 0), 18)
		ln.visible = false
		impact_root.add_child(ln)
		var ang := (float(i) / 6.0) * TAU + 0.4
		lemon_slices.append({
			"node": ln,
			"vx": cos(ang) * rng.randf_range(2.8, 4.9),
			"vy": rng.randf_range(3.4, 5.6),
			"vz": sin(ang) * rng.randf_range(1.4, 2.6),
			"rot": Vector3(rng.randf_range(-8, 8), rng.randf_range(-10, 10), rng.randf_range(-9, 9)),
		})

	# 16 Amber tea splash droplets
	var drop_mat := _make_mat(Color("D97706"), 0.12, 0.04, Color("F59E0B"), 0.35, 0.90)
	for i in range(16):
		var dr := _add_sphere(impact_root, Vector3.ZERO, rng.randf_range(0.08, 0.15), drop_mat, Vector3(1.0, 1.35, 1.0), 10)
		dr.visible = false
		var ang := (float(i) / 16.0) * TAU + rng.randf_range(-0.2, 0.2)
		tea_drops.append({
			"node": dr,
			"vx": cos(ang) * rng.randf_range(2.2, 5.8),
			"vy": rng.randf_range(2.6, 5.8),
			"vz": sin(ang) * rng.randf_range(1.6, 3.2),
		})

	# 10 Crispy golden pineapple-bun crumbs
	for i in range(10):
		var cr := _add_box(impact_root, Vector3.ZERO, Vector3(0.14, 0.10, 0.12), lattice_mat)
		cr.visible = false
		var ang := (float(i) / 10.0) * TAU + 0.2
		crumbs.append({
			"node": cr,
			"vx": cos(ang) * rng.randf_range(1.8, 4.6),
			"vy": rng.randf_range(2.4, 4.8),
			"vz": sin(ang) * rng.randf_range(1.2, 2.6),
			"rot": Vector3(rng.randf_range(-12, 12), rng.randf_range(-12, 12), rng.randf_range(-12, 12)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		bun_root.visible = false
		glass_root.visible = false
		impact_root.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	bun_root.visible = true
	glass_root.visible = true

	if idx < IMPACT_FRAME:
		var p := float(idx) / float(IMPACT_FRAME)
		var ep := _ease_in_quad(p)
		bun_root.position = Vector3(-3.6, 2.35, 0.1).lerp(Vector3(-0.78, 0.22, 0.28), ep)
		bun_root.rotation_degrees = Vector3(16.0, 22.0, lerpf(-32.0, -6.0, ep))
		bun_root.scale = Vector3.ONE * lerpf(0.88, 1.06, p)
		glass_root.position = Vector3(3.6, 2.45, -0.1).lerp(Vector3(0.76, 0.18, 0.22), ep)
		glass_root.rotation_degrees = Vector3(10.0, -18.0, lerpf(34.0, 8.0, ep))
		glass_root.scale = Vector3.ONE * lerpf(0.88, 1.04, p)
		impact_root.visible = false
		set_shadow(Vector3(0.0, 0.0, 0.25), 0.7 + ep * 0.9, 0.45 + ep * 0.55, 0.10 + ep * 0.30)
		return

	var dt := float(idx - IMPACT_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 30.0) / 10.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == IMPACT_FRAME:
		bun_root.position = Vector3(-0.68, 0.05, 0.32)
		bun_root.rotation_degrees = Vector3(12.0, 18.0, -10.0)
		bun_root.scale = Vector3(1.32, 0.64, 1.24)
		glass_root.position = Vector3(0.68, 0.04, 0.26)
		glass_root.rotation_degrees = Vector3(8.0, -16.0, 16.0)
		glass_root.scale = Vector3(1.20, 0.76, 1.18)
		set_shadow(Vector3(0.0, 0.0, 0.28), 1.55, 1.05, 0.48)
	elif idx <= 16:
		var rp := float(idx - IMPACT_FRAME) / 11.0
		var hop := sin(rp * PI)
		bun_root.position = Vector3(-0.68 - rp * 0.75, 0.08 + hop * 0.62, 0.32)
		bun_root.rotation_degrees = Vector3(10.0, 18.0 - rp * 20.0, -10.0 + rp * 28.0)
		bun_root.scale = Vector3(lerpf(1.24, 0.98, rp), lerpf(0.72, 1.10, hop), lerpf(1.18, 0.98, rp))
		glass_root.position = Vector3(0.68 + rp * 0.75, 0.06 + hop * 0.56, 0.26)
		glass_root.rotation_degrees = Vector3(6.0, -16.0 + rp * 22.0, 16.0 - rp * 34.0)
		glass_root.scale = Vector3(lerpf(1.14, 0.98, rp), lerpf(0.84, 1.08, hop), lerpf(1.12, 0.98, rp))
		set_shadow(Vector3(0.0, 0.0, 0.28), 1.45 - rp * 0.25, 0.95 - rp * 0.15, 0.38 - rp * 0.15)
	else:
		var ep := clampf(float(idx - 17) / 22.0, 0.0, 1.0)
		var fsc := maxf(0.01, 1.0 - maxf(0.0, ep - 0.62) / 0.38)
		bun_root.position = Vector3(-1.43, 0.14, 0.32).lerp(Vector3(-5.6, 1.75, 0.65), ep)
		bun_root.position.y += sin(ep * PI) * 0.72
		bun_root.rotation_degrees = Vector3(12.0 + ep * 95.0, -2.0, 18.0 + ep * 165.0)
		bun_root.scale = Vector3.ONE * fsc
		glass_root.position = Vector3(1.43, 0.12, 0.26).lerp(Vector3(5.6, 1.85, 0.55), ep)
		glass_root.position.y += sin(ep * PI) * 0.68
		glass_root.rotation_degrees = Vector3(8.0 - ep * 80.0, 6.0, -18.0 - ep * 170.0)
		glass_root.scale = Vector3.ONE * fsc
		set_shadow(Vector3(0.0, 0.0, 0.28), 1.0 * fsc, 0.7 * fsc, maxf(0.0, 0.20 * (1.0 - ep * 1.6)))
		if ep >= 0.98:
			bun_root.visible = false
			glass_root.visible = false

	# Flash & twin splash rings
	if dt < 0.18:
		var fp := dt / 0.18
		flash_plane.visible = true
		flash_plane.scale = Vector3(0.95 + fp * 1.35, 1.0, 0.78 + fp * 1.1)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.80)
	else:
		flash_plane.visible = false

	if dt < 0.48:
		var wp := dt / 0.48
		var ewp := _ease_out_cubic(wp)
		splash_ring.visible = true
		splash_ring.scale = Vector3(0.85 + ewp * 3.1, 0.25, 0.85 + ewp * 2.4)
		splash_ring_mat.albedo_color = Color(0.86, 0.96, 1.0, (1.0 - wp) * 0.88)
		tea_ring.visible = true
		tea_ring.scale = Vector3(0.65 + ewp * 2.4, 0.25, 0.65 + ewp * 1.9)
		tea_ring_mat.albedo_color = Color(0.99, 0.73, 0.45, (1.0 - wp) * 0.90)
	else:
		splash_ring.visible = false
		tea_ring.visible = false

	var bt := dt + 0.10
	for ic in ice_cubes:
		var node: Node3D = ic["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(ic["vx"]) * bt, maxf(-0.35, 0.45 + float(ic["vy"]) * bt - 4.9 * bt * bt), float(ic["vz"]) * bt)
		node.rotation = ic["rot"] * bt
		node.scale = Vector3.ONE * tail

	for ln in lemon_slices:
		var node: Node3D = ln["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(ln["vx"]) * bt, maxf(-0.3, 0.55 + float(ln["vy"]) * bt - 4.9 * bt * bt), float(ln["vz"]) * bt)
		node.rotation = ln["rot"] * bt
		node.scale = Vector3.ONE * tail

	for dr in tea_drops:
		var node: Node3D = dr["node"]
		var drop_fade := clampf(1.0 - dt / 0.78, 0.0, 1.0)
		node.visible = drop_fade > 0.02
		node.position = Vector3(float(dr["vx"]) * bt, maxf(0.05, 0.4 + float(dr["vy"]) * bt - 5.2 * bt * bt), float(dr["vz"]) * bt)
		node.scale = Vector3.ONE * drop_fade

	for cr in crumbs:
		var node: Node3D = cr["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(cr["vx"]) * bt, maxf(-0.25, 0.35 + float(cr["vy"]) * bt - 4.9 * bt * bt), float(cr["vz"]) * bt)
		node.rotation = cr["rot"] * bt
		node.scale = Vector3.ONE * tail
