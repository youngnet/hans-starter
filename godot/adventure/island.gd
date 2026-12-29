extends "res://island_view.gd"

const Navigation := preload("res://navigation.gd")
const SunPond := preload("res://sun_pond.gd")
var pond := SunPond.new()
const TOUCH_MAP := preload("res://art/sights.png")
const SPEED := 164.0
const ARRIVAL := {"fox": Vector2(0, 47), "deer": Vector2(46, 9),
	"cat": Vector2(-42, 10), "bear": Vector2(-43, 19)}
var terrain_ink := TOUCH_MAP.get_image()
var navigation := Navigation.new()
var bridge
var callback
var frozen := true
var initialized := false
var layout_state: Array = []
var destination: Dictionary = {}
var pressed := false
var steering := false
var pointer := Vector2.ZERO
var origin := Vector2.ZERO
var held := ""
var elapsed_press := 0.0

func _ready() -> void:
	pond.hide()
	add_child(pond)
	build_world()
	get_viewport().size_changed.connect(_resize)
	if OS.has_feature("web"):
		bridge = JavaScriptBridge.get_interface("HanziAdventure")
		if bridge != null:
			# 保持回调的强引用直到整个场景随 iframe 一起退出。
			callback = JavaScriptBridge.create_callback(_receive)
			bridge.receive = callback
			_send("ready")
			return
	# 在编辑器中能直接走遍五个区域，方便检查通行层和图集。
	_sync({"zone": "home", "paused": false, "mode": "walk", "night": false,
		"signs": true, "reduced": false, "selected": "", "received": [],
		"layout": [{"id": "cottage", "col": 1, "row": 0, "flipped": false},
		{"id": "tree", "col": 4, "row": 0, "flipped": false}]})

func _send(kind: String, value := "") -> void:
	if bridge != null:
		bridge.send(kind, value)

func _receive(args: Array) -> void:
	if args.is_empty():
		return
	var message = JSON.parse_string(str(args[0]))
	if not message is Dictionary:
		return
	match message.get("type"):
		"state": _sync(message)
		"bounds":
			safe = Rect2(message.x, message.y, message.width, message.height)
			_resize()
		"play":
			if frozen or mode != "walk" or zone != "home":
				return
			for obj in furniture:
				if obj.id == message.id and obj.id in island.play:
					_walk_to(obj.at + Vector2(0, 15), {"kind": "ride", "id": obj.id, "at": obj.at})
					return

func _resize() -> void:
	_cancel_drag()
	if pond.visible:
		pond.queue_redraw()
	queue_redraw()

func _cancel_drag() -> void:
	pressed = false
	steering = false
	dragging = ""
	held = ""
	grab = Vector2i.ZERO
	elapsed_press = 0

func _stop() -> void:
	_cancel_drag()
	path.clear()
	destination = {}
	moving = false
	ride = ""

func _sync(state: Dictionary) -> void:
	frozen = state.paused
	signs = state.signs
	reduced = state.reduced
	selected = state.selected
	night = state.night
	received = state.received
	if frozen:
		_cancel_drag()
	if mode != state.mode or zone != state.zone:
		_stop()
	mode = state.mode
	pond.visible = mode == "pond"
	if pond.visible:
		pond.sync(state.pond, reduced)
	if not initialized or layout_state != state.layout:
		layout_state = state.layout
		set_furniture(layout_state)
		navigation.rebuild(furniture)
		player = navigation.safe_position(player)
	if not initialized or zone != state.zone:
		zone = state.zone
		var location: Dictionary = island.home if zone == "home" else island.friends[zone]
		player = navigation.safe_position(Vector2(location.x, location.y) + ARRIVAL.get(zone, Vector2.ZERO))
		facing = Vector2.DOWN
		camera = _focus()
	initialized = true
	set_process(not frozen)
	queue_redraw()

func _focus() -> Vector2:
	var aim := player - Vector2(0, 39)
	# 落脚点和三个礼物尽量同时入镜，移动出小广场再跟随。
	if zone != "home":
		var npc: Dictionary = island.friends[zone]
		var center := Vector2(npc.x, npc.y - 39 if zone == "fox" else npc.y - 20)
		if aim.distance_to(center) < 95:
			return center
	return aim

func _zone_at(p: Vector2) -> String:
	if p.y < 295:
		return "fox"
	if p.y > 807:
		return "bear"
	if p.x < 315:
		return "deer"
	if p.x > 965:
		return "cat"
	if p.x > 380 and p.x < 900 and p.y > 365 and p.y < 754:
		return "home"
	return zone

func _walk_to(p: Vector2, target := {}) -> void:
	ride = ""
	path = navigation.route(player, p)
	destination = target
	if path.is_empty():
		destination = {}
		return

func _spark(point: Vector2) -> void:
	celebration = point
	spark_time = 0.8
	queue_redraw()

func _arrive() -> void:
	var obj := destination
	destination = {}
	moving = false
	facing = Vector2.DOWN
	if obj.is_empty():
		return
	if obj.at.distance_to(player) > 90:
		return
	_spark(obj.at)
	if obj.kind == "ride":
		ride = obj.id
		if ride == "wheel":
			wheel_angle = snappedf(wheel_angle, PI / 4)
		ride_time = RIDE_TIME
		_send("riding", ride)
	elif obj.kind == "friend":
		_send("friend", obj.id)
	elif obj.kind == "sign":
		if signs:
			_send("sign", obj.id)
	else:
		_send("item", obj.id)

func _advance(delta: float) -> void:
	var direction := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	var before := player
	if direction != Vector2.ZERO:
		path.clear()
		destination = {}
		var p := player + direction * SPEED * delta
		if navigation.can_stand(p):
			player = p
		facing = direction
	elif not path.is_empty():
		var budget := SPEED * delta
		while budget > 0 and not path.is_empty():
			var length := player.distance_to(path[0])
			player = player.move_toward(path[0], budget)
			budget -= length
			if player == path[0]:
				path.remove_at(0)
	moving = before != player
	if moving:
		step_time += delta
		facing = (player - before).normalized()
		var next := _zone_at(player)
		if next != zone:
			zone = next
			_send("visit", zone)
	if path.is_empty() and (not destination.is_empty() or (moving and direction == Vector2.ZERO)):
		_arrive()

func _process(delta: float) -> void:
	if frozen:
		return
	var dt := minf(delta, 0.067)
	if mode == "pond":
		pond.advance(dt)
		return
	clock += dt
	if not reduced:
		if ride != "wheel":
			wheel_angle += dt * 0.18
		wind_angle += dt * (3.2 if ride == "mill" else 0.84)
	spark_time = maxf(0, spark_time - dt)
	failed_time = maxf(0, failed_time - dt)
	if mode == "walk":
		if ride != "":
			ride_time -= dt
			if ride_time <= 0:
				ride = ""
				_spark(player)
		else:
			if pressed:
				elapsed_press += dt
				if elapsed_press > 0.32:
					steering = true
					var ahead := (pointer - offset) / scale_factor - player
					_walk_to(player + ahead.limit_length(96))
					elapsed_press = 0.26
			_advance(dt)
		camera = _focus() if reduced else camera.lerp(_focus(), 1 - exp(-dt * 9))
	queue_redraw()

func _pick(p: Vector2) -> Dictionary:
	var nearest: Dictionary = {}
	var best := INF
	for obj in furniture + objects:
		var size: float = obj.w
		var middle: Vector2 = obj.at - Vector2(0, size * 0.45)
		if Rect2(middle - Vector2.ONE * size * 0.48, Vector2.ONE * size * 0.96).grow(3).has_point(p):
			var distance := middle.distance_to(p)
			if distance < best:
				best = distance
				nearest = obj
	return nearest

# 先检查前景物件，再按底图的 4 像素分区查找实景字。
func _sight(p: Vector2) -> String:
	if (p - player + Vector2(0, 24)).length() < 23 and ride.is_empty():
		return "rabbit"
	for prop in props:
		var box := Rect2(prop.at - Vector2(prop.w * 0.44, prop.h * 0.83), Vector2(prop.w * 0.88, prop.h * 0.78))
		if box.has_point(p):
			if prop.tile == 7 or prop.tile == 8:
				return "shop"
			if prop.tile in [0, 1, 2, 5, 6]:
				return "woods" if prop.at.x < 320 else "leaves"
	var x := floori(p.x / 4.0)
	var y := floori(p.y / 4.0)
	if x < 0 or y < 0 or x >= terrain_ink.get_width() or y >= terrain_ink.get_height():
		return "sea"
	var tile := terrain_ink.get_pixel(x, y).r8
	for key in island.sights:
		if island.sights[key].tile == tile:
			return key
	return ""

func _tap(p: Vector2) -> void:
	if mode == "walk":
		if zone == "home" and PAINTING.has_point(p):
			_send("pond")
			return
		if bird.distance_to(player) < 162 and (bird - Vector2(0, 25)).distance_to(p) < 26:
			_send("map")
			return
		# 字牌可以直接点读。只有隔着桥点到另一区的字牌时才需要先走过去。
		if signs:
			for label in labels:
				if label.box.has_point(p):
					var item: Dictionary = label.item
					var area: String = "home" if item.kind == "home" else item.get("owner", item.id)
					if area == zone:
						_stop()
						_send("sign", item.id)
					else:
						_walk_to(item.at + Vector2(0, 16), {"kind": "sign", "id": item.id, "at": item.at})
					return
		var obj := _pick(p)
		if obj.is_empty():
			var sight := _sight(p)
			if signs and sight != "":
				_send("sight", sight)
			if sight == "sea":
				_spark(p + Vector2(0, 24))
			elif sight != "rabbit":
				_walk_to(p)
		else:
			_walk_to(obj.at + Vector2(0, 16), obj)
		return
	if not yard.has_point(p):
		return
	var grid := cell_at(p) - (grab if dragging != "" else Vector2i.ZERO)
	var item := at_cell(grid)
	if mode == "search":
		if item != "":
			_send("guess", item)
		return
	if dragging.is_empty() and item != "":
		_send("select", item)
		return
	var id := selected if dragging.is_empty() else dragging
	if id == "":
		_send("inventory")
		return
	if not fits(id, grid):
		failed_cell = grid
		failed_time = 0.65
		_send("full")
		return
	_spark(make_item(id, grid, false).at)
	_send("place", JSON.stringify({"id": id, "col": grid.x, "row": grid.y}))

func _unhandled_input(event: InputEvent) -> void:
	if frozen or mode == "pond":
		return
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_ESCAPE:
			_send("pause")
		elif event.keycode == KEY_SPACE or event.keycode == KEY_ENTER:
			var closest: Dictionary = {}
			var radius := 112.0
			for obj in furniture + objects:
				var distance := player.distance_to(obj.at)
				if distance < radius:
					closest = obj
					radius = distance
			if not closest.is_empty() and mode == "walk":
				_walk_to(closest.at + Vector2(0, 16), closest)
		return
	# Web 的触屏事件由 Godot 合成同一组鼠标按下、移动、松开事件。
	if event is InputEventMouseMotion and pressed:
		pointer = event.position
		cursor = (pointer - offset) / scale_factor
		if mode == "design" and held != "" and cursor.distance_to(origin) > 6:
			dragging = held
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		pointer = event.position
		cursor = (pointer - offset) / scale_factor
		if event.pressed:
			pressed = true
			elapsed_press = 0
			origin = cursor
			if mode == "design" and yard.has_point(cursor):
				held = at_cell(cell_at(cursor))
				if held == "":
					held = selected
				else:
					for obj in furniture:
						if obj.id == held:
							grab = cell_at(cursor) - obj.grid
							break
		elif pressed:
			if steering:
				path.clear()
				facing = Vector2.DOWN
			else:
				_tap(cursor)
			_cancel_drag()
