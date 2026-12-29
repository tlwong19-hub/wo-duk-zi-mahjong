extends "res://common/win_base.gd"

var galaxy_root: Node3D
var core_mat: StandardMaterial3D
var accretion_gold: MeshInstance3D
var accretion_mag: MeshInstance3D
var ring_nova: MeshInstance3D
var ring_nova_mat: StandardMaterial3D
var ring_star: MeshInstance3D
var ring_star_mat: StandardMaterial3D
var planets: Array[Dictionary] = []
var prisms: Array[Dictionary] = []


func _get_seed() -> int:
	return 900001


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.25, 9.9), Vector3(0.0, 1.15, 0.0), 39.0)
	key_light.light_color = Color(0.95, 0.90, 1.0)
	key_light.light_energy = 2.05
	rim_light.light_color = Color(0.60, 0.85, 1.0)
	rim_light.light_energy = 1.5
	add_glint_light(Vector3(-1.8, 3.6, 4.6), Color("E879F9"), 2.4)
	add_glint_light(Vector3(1.8, 1.8, 4.2), Color("FDE047"), 2.1)

	var void_mat := _make_mat(Color("1E1B4B"), 0.14, 0.25, Color("7C3AED"), 0.85)
	core_mat = _make_mat(Color("FDE68A"), 0.08, 0.0, Color("F59E0B"), 1.9)
	var mag_mat := _make_mat(Color("F472B6"), 0.14, 0.12, Color("E879F9"), 1.55)
	var cyan_mat := _make_mat(Color("67E8F9"), 0.14, 0.14, Color("38BDF8"), 1.45)
	var indigo_mat := _make_mat(Color("A78BFA"), 0.16, 0.16, Color("8B5CF6"), 1.25)
	var gold_mat := _make_mat(Color("FEF08A"), 0.14, 0.36, Color("FACC15"), 1.35)

	galaxy_root = Node3D.new()
	galaxy_root.position = Vector3(0.0, 1.20, 0.0)
	world_root.add_child(galaxy_root)

	# Singularity core + golden halo shell
	_add_sphere(galaxy_root, Vector3.ZERO, 0.56, void_mat, Vector3.ONE, 24)
	_add_sphere(galaxy_root, Vector3.ZERO, 0.72, _make_mat(Color("FDE047"), 0.10, 0.0, Color("F59E0B"), 1.6, 0.36), Vector3.ONE, 20)

	# Tilted golden-magenta double accretion rings
	accretion_gold = _add_torus(galaxy_root, Vector3.ZERO, 1.06, 1.28, core_mat, Vector3(68.0, 0.0, -24.0), 36)
	accretion_mag = _add_torus(galaxy_root, Vector3.ZERO, 1.42, 1.58, mag_mat, Vector3(-56.0, 24.0, 32.0), 36)

	# Expanding supernova rings
	ring_nova_mat = _make_mat(Color("FDE047"), 0.12, 0.0, Color("E879F9"), 1.9, 0.0, true)
	ring_nova = _add_torus(world_root, Vector3(0.0, 1.20, -0.25), 1.35, 1.48, ring_nova_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_nova.visible = false

	ring_star_mat = _make_mat(Color("67E8F9"), 0.12, 0.0, Color("38BDF8"), 1.75, 0.0, true)
	ring_star = _add_torus(world_root, Vector3(0.0, 1.20, -0.35), 1.55, 1.66, ring_star_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_star.visible = false

	# 6 Orbiting crystal planets/moons
	var pmats := [cyan_mat, mag_mat, gold_mat, indigo_mat, cyan_mat, gold_mat]
	for i in range(6):
		var pnode := Node3D.new()
		var r := 0.24 if (i % 2 == 0) else 0.18
		_add_sphere(pnode, Vector3.ZERO, r, pmats[i], Vector3.ONE, 16)
		if i % 2 == 0:
			_add_torus(pnode, Vector3.ZERO, r * 1.45, r * 1.72, gold_mat, Vector3(68.0, 0.0, 22.0), 20)
		pnode.visible = false
		world_root.add_child(pnode)
		planets.append({
			"node": pnode,
			"rad": rng.randf_range(1.75, 2.55),
			"phase": (float(i) / 6.0) * TAU,
			"tilt": rng.randf_range(-0.38, 0.38),
			"speed": rng.randf_range(1.15, 1.75),
		})

	# 24 Starlight prism crystals erupting outward
	var smats := [gold_mat, cyan_mat, mag_mat, indigo_mat]
	for i in range(24):
		var pr := _add_prism(world_root, Vector3.ZERO, Vector3(0.18, 0.42, 0.18), smats[i % smats.size()])
		pr.visible = false
		var ang := (float(i) / 24.0) * TAU + rng.randf_range(-0.15, 0.15)
		prisms.append({
			"node": pr,
			"rad": rng.randf_range(2.05, 3.35),
			"phase": ang,
			"rot": Vector3(rng.randf_range(-8, 8), rng.randf_range(-10, 10), rng.randf_range(-8, 8)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		galaxy_root.visible = false
		ring_nova.visible = false
		ring_star.visible = false
		for pd in planets:
			var n: Node3D = pd["node"]
			n.visible = false
		for prd in prisms:
			var n: Node3D = prd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var t := float(idx) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	galaxy_root.visible = true
	set_shadow(Vector3.ZERO, 1.0, 0.7, 0.0)

	accretion_gold.rotation_degrees = Vector3(68.0, t * 145.0, -24.0)
	accretion_mag.rotation_degrees = Vector3(-56.0, 24.0 - t * 125.0, 32.0 + t * 50.0)

	if idx < CLIMAX_FRAME:
		# Singularity collapses tightly before supernova burst
		var p := float(idx) / float(CLIMAX_FRAME)
		var sc := lerpf(1.25, 0.36, _ease_in_quad(p))
		galaxy_root.scale = Vector3.ONE * sc
		core_mat.emission_energy_multiplier = 1.6 + p * 2.2
		ring_nova.visible = false
		ring_star.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	var burst_s := lerpf(1.18, 1.05, _ease_out_cubic(minf(1.0, dt / 0.36)))
	galaxy_root.scale = Vector3.ONE * (burst_s * tail)
	core_mat.emission_energy_multiplier = (1.9 + absf(sin(dt * 9.0)) * 0.9) * tail

	if dt < 0.85:
		var wp := dt / 0.85
		var ewp := _ease_out_cubic(wp)
		ring_nova.visible = true
		ring_nova.scale = Vector3.ONE * (0.78 + ewp * 1.75)
		ring_nova_mat.albedo_color = Color(0.99, 0.88, 0.28, (1.0 - wp) * 0.92)
	else:
		ring_nova.visible = false

	if dt > 0.14 and dt < 1.02:
		var wp2 := (dt - 0.14) / 0.88
		var ewp2 := _ease_out_cubic(wp2)
		ring_star.visible = true
		ring_star.scale = Vector3.ONE * (0.68 + ewp2 * 1.75)
		ring_star_mat.albedo_color = Color(0.40, 0.91, 0.98, (1.0 - wp2) * 0.86)
	else:
		ring_star.visible = false

	var spread := 0.38 + 0.62 * _ease_out_cubic(dt / 0.36)
	for pd in planets:
		var node: Node3D = pd["node"]
		node.visible = tail > 0.01
		var ang: float = float(pd["phase"]) + dt * float(pd["speed"])
		var r: float = float(pd["rad"]) * spread
		node.position = Vector3(
			cos(ang) * r,
			1.20 + sin(ang) * r * float(pd["tilt"]) + sin(ang * 2.0) * 0.35,
			sin(ang) * r * 0.65
		)
		node.rotation = Vector3(0.0, dt * 1.8, 0.25)
		node.scale = Vector3.ONE * tail

	for prd in prisms:
		var node: Node3D = prd["node"]
		node.visible = tail > 0.01
		var ang: float = float(prd["phase"]) + dt * 1.05
		var r: float = float(prd["rad"]) * spread
		node.position = Vector3(
			cos(ang) * r,
			1.20 + sin(ang) * r * 0.72,
			cos(ang * 2.0) * 0.45
		)
		node.rotation = prd["rot"] * (dt + 0.1)
		node.scale = Vector3.ONE * tail
