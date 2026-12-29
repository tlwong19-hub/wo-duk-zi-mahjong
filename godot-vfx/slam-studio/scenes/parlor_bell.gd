extends "res://common/slam_base.gd"

const IMPACT_FRAME := 5

var bell_root: Node3D
var plunger_node: Node3D
var impact_root: Node3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var ring_neon: MeshInstance3D
var ring_neon_mat: StandardMaterial3D
var flash_plane: MeshInstance3D
var flash_mat: ShaderMaterial

var stars: Array[Dictionary] = []
var sound_arcs: Array[MeshInstance3D] = []
var sound_arc_mat: StandardMaterial3D


func _get_seed() -> int:
	return 198804


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 3.05, 9.6), Vector3(0.0, 1.05, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.95, 0.80)
	key_light.light_energy = 2.15
	rim_light.light_color = Color(0.65, 0.95, 1.0)
	rim_light.light_energy = 1.4

	var glint := OmniLight3D.new()
	glint.position = Vector3(-1.8, 3.6, 4.4)
	glint.light_color = Color("FFF3B0")
	glint.light_energy = 2.8
	glint.omni_range = 12.0
	world_root.add_child(glint)

	var brass_dome := _make_mat(Color("FACC15"), 0.16, 0.44, Color("F59E0B"), 0.48)
	var brass_bright := _make_mat(Color("FEF08A"), 0.12, 0.46, Color("FDE047"), 0.65)
	var mahogany := _make_mat(Color("5C240B"), 0.34, 0.08)
	var trim_red := _make_mat(Color("DC2626"), 0.28, 0.12)
	var plunger_metal := _make_mat(Color("F1F5F9"), 0.14, 0.42, Color("E2E8F0"), 0.30)

	# Iconic HK mahjong parlor brass service bell
	bell_root = Node3D.new()
	world_root.add_child(bell_root)
	# Stepped mahogany base + red velvet accent ring
	_add_cyl(bell_root, Vector3(0.0, 0.14, 0.0), 1.38, 1.48, 0.28, mahogany, Vector3.ZERO, 32)
	_add_torus(bell_root, Vector3(0.0, 0.28, 0.0), 1.24, 1.36, trim_red, Vector3.ZERO, 32)
	# Gleaming dome hemisphere (scaled sphere with brass collar ring)
	_add_sphere(bell_root, Vector3(0.0, 0.32, 0.0), 1.18, brass_dome, Vector3(1.0, 0.88, 1.0), 30)
	_add_torus(bell_root, Vector3(0.0, 0.34, 0.0), 1.10, 1.22, brass_bright, Vector3.ZERO, 32)
	_add_torus(bell_root, Vector3(0.0, 1.14, 0.0), 0.32, 0.42, mahogany, Vector3.ZERO, 24)

	# Depressible plunger button on top
	plunger_node = Node3D.new()
	plunger_node.position = Vector3(0.0, 1.38, 0.0)
	bell_root.add_child(plunger_node)
	_add_cyl(plunger_node, Vector3(0.0, 0.06, 0.0), 0.16, 0.18, 0.32, plunger_metal, Vector3.ZERO, 20)
	_add_cyl(plunger_node, Vector3(0.0, 0.26, 0.0), 0.44, 0.40, 0.14, plunger_metal, Vector3.ZERO, 24)
	_add_sphere(plunger_node, Vector3(0.0, 0.32, 0.0), 0.32, brass_bright, Vector3(1.0, 0.22, 1.0), 20)

	# Acoustic floating halo rings around dome
	sound_arc_mat = _make_mat(Color("67E8F9"), 0.14, 0.0, Color("22D3EE"), 1.6, 0.0, true)
	for i in range(2):
		var arc := _add_torus(world_root, Vector3(0.0, 1.05, 0.25), 1.25 + float(i) * 0.45, 1.32 + float(i) * 0.45, sound_arc_mat, Vector3.ZERO, 32)
		arc.visible = false
		sound_arcs.append(arc)

	# Impact burst props
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.05, 0.25)
	world_root.add_child(impact_root)

	flash_mat = _make_radial_glow_mat(Color("FFF6C2"), 1.65, 0.0, true)
	flash_plane = _add_plane(impact_root, Vector3(0.0, 0.03, 0.0), Vector2(4.2, 3.2), flash_mat)

	ring_gold_mat = _make_mat(Color("FDE047"), 0.14, 0.0, Color("FACC15"), 1.6, 0.0, true)
	ring_gold = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.90, 0.99, ring_gold_mat, Vector3.ZERO, 32)
	ring_gold.visible = false

	ring_neon_mat = _make_mat(Color("67E8F9"), 0.14, 0.0, Color("EC4899"), 1.4, 0.0, true)
	ring_neon = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.62, 0.69, ring_neon_mat, Vector3.ZERO, 32)
	ring_neon.visible = false

	# 14 sparkling brass chime stars
	var star_cols := [brass_bright, _make_mat(Color("67E8F9"), 0.12, 0.0, Color("22D3EE"), 1.8, 1.0, true), _make_mat(Color("F9A8D4"), 0.12, 0.0, Color("EC4899"), 1.6, 1.0, true)]
	for i in range(14):
		var st := Node3D.new()
		var sm: Material = star_cols[i % 3]
		_add_box(st, Vector3.ZERO, Vector3(0.24, 0.24, 0.06), sm, Vector3.ZERO)
		_add_box(st, Vector3.ZERO, Vector3(0.24, 0.24, 0.06), sm, Vector3(0, 0, 45))
		st.visible = false
		impact_root.add_child(st)
		var ang := (float(i) / 14.0) * TAU + rng.randf_range(-0.16, 0.16)
		stars.append({
			"node": st,
			"vx": cos(ang) * rng.randf_range(2.6, 5.2),
			"vy": rng.randf_range(3.2, 5.8),
			"vz": sin(ang) * rng.randf_range(1.2, 2.6),
			"rot": Vector3(0.0, rng.randf_range(-8, 8), rng.randf_range(-10, 10)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		bell_root.visible = false
		impact_root.visible = false
		for arc in sound_arcs:
			arc.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	bell_root.visible = true

	if idx < IMPACT_FRAME:
		var p := float(idx) / float(IMPACT_FRAME)
		var ep := _ease_in_quad(p)
		bell_root.position = Vector3(0.0, lerpf(2.65, 0.12, ep), 0.25)
		bell_root.rotation_degrees = Vector3(0.0, 0.0, sin(p * PI) * 8.0)
		bell_root.scale = Vector3.ONE * lerpf(0.92, 1.06, p)
		plunger_node.position = Vector3(0.0, 1.42, 0.0)
		impact_root.visible = false
		for arc in sound_arcs:
			arc.visible = false
		set_shadow(Vector3(0.0, 0.0, 0.25), 0.72 + ep * 0.85, 0.52 + ep * 0.55, 0.10 + ep * 0.36)
		return

	var dt := float(idx - IMPACT_FRAME) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 30.0) / 10.0), 0.0, 1.0)
	impact_root.visible = true

	if idx == IMPACT_FRAME:
		bell_root.position = Vector3(0.0, 0.0, 0.25)
		bell_root.scale = Vector3(1.26, 0.76, 1.24)
		plunger_node.position = Vector3(0.0, 1.18, 0.0)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.62, 1.15, 0.50)
	elif idx <= 20:
		var rp := float(idx - IMPACT_FRAME) / 15.0
		var ring_vib := sin(rp * PI * 6.0) * (1.0 - rp) * 7.5
		bell_root.position = Vector3(0.0, sin(rp * PI) * 0.18, 0.25)
		bell_root.rotation_degrees = Vector3(0.0, 0.0, ring_vib)
		bell_root.scale = Vector3(lerpf(1.16, 1.0, _ease_out_cubic(rp)), lerpf(0.84, 1.0, _ease_out_cubic(rp)), lerpf(1.14, 1.0, _ease_out_cubic(rp)))
		plunger_node.position = Vector3(0.0, lerpf(1.18, 1.38, _ease_out_cubic(rp * 1.4)), 0.0)
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.5 - rp * 0.2, 1.05 - rp * 0.15, 0.44 - rp * 0.16)
	else:
		var ep := clampf(float(idx - 21) / 18.0, 0.0, 1.0)
		var fsc := maxf(0.01, 1.0 - maxf(0.0, ep - 0.40) / 0.60)
		bell_root.position = Vector3(0.0, ep * 0.9, 0.25)
		bell_root.rotation_degrees = Vector3(0.0, ep * 32.0, 0.0)
		bell_root.scale = Vector3.ONE * fsc
		set_shadow(Vector3(0.0, 0.0, 0.25), 1.2 * fsc, 0.85 * fsc, maxf(0.0, 0.24 * (1.0 - ep)))
		if ep >= 0.98:
			bell_root.visible = false

	# Acoustic floating rings pulsing from top of bell
	if dt < 0.65:
		var ap := dt / 0.65
		sound_arc_mat.albedo_color = Color(0.40, 0.91, 0.98, (1.0 - ap) * 0.90)
		for i in range(sound_arcs.size()):
			var arc := sound_arcs[i]
			arc.visible = true
			var sc := 0.85 + _ease_out_cubic(ap) * (1.1 + float(i) * 0.45)
			arc.position = Vector3(0.0, 1.1 + ap * (0.9 + float(i) * 0.45), 0.25)
			arc.scale = Vector3(sc, 0.22, sc)
	else:
		for arc in sound_arcs:
			arc.visible = false

	if dt < 0.20:
		var fp := dt / 0.20
		flash_plane.visible = true
		flash_plane.scale = Vector3(0.95 + fp * 1.4, 1.0, 0.78 + fp * 1.1)
		flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.88)
	else:
		flash_plane.visible = false

	if dt < 0.50:
		var wp := dt / 0.50
		var ewp := _ease_out_cubic(wp)
		ring_gold.visible = true
		ring_gold.scale = Vector3(0.9 + ewp * 3.1, 0.25, 0.9 + ewp * 2.4)
		ring_gold_mat.albedo_color = Color(0.99, 0.88, 0.28, (1.0 - wp) * 0.94)
		ring_neon.visible = true
		ring_neon.scale = Vector3(0.66 + ewp * 2.4, 0.25, 0.66 + ewp * 1.9)
		ring_neon_mat.albedo_color = Color(0.40, 0.91, 0.98, (1.0 - wp) * 0.88)
	else:
		ring_gold.visible = false
		ring_neon.visible = false

	var bt := dt + 0.09
	for sd in stars:
		var node: Node3D = sd["node"]
		node.visible = tail > 0.01
		node.position = Vector3(float(sd["vx"]) * bt, maxf(-0.2, 0.55 + float(sd["vy"]) * bt - 4.2 * bt * bt), float(sd["vz"]) * bt)
		node.rotation = sd["rot"] * bt
		node.scale = Vector3.ONE * tail
