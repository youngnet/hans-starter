extends SceneTree

# 直接运行游戏包里的场景，验证图集、通行层、完整庭院和游乐设施。
var failures := 0

func _initialize() -> void:
	call_deferred("check_scene")

func verify(result: bool, detail: String) -> void:
	if not result:
		printerr("星灯岛检查失败：", detail)
		failures += 1

func check_route(scene, target: Vector2, name: String) -> void:
	var path: PackedVector2Array = scene.navigation.route(scene.player, target)
	verify(not path.is_empty(), "无法到达 " + name)
	for point in path:
		verify(scene.navigation.can_stand(point), "路径穿过障碍 " + name)

func check_scene() -> void:
	var scene = load("res://island.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	# 在院门正中摆大件时，物体与门框之间仍应留下可通行的网格。
	var gates := [Vector2(640, 270), Vector2(640, 831), Vector2(305, 552), Vector2(972, 552)]
	for row in range(4):
		for col in range(5):
			var item = scene.make_item("wheel", Vector2i(col, row), false)
			scene.navigation.rebuild([item])
			scene.player = scene.navigation.safe_position(scene.HOME)
			for gate in gates:
				check_route(scene, gate, "门 %s 和摩天轮 %s" % [gate, item.at])
			check_route(scene, item.at + Vector2(0, 15), "摩天轮 %s" % item.at)
	scene.player = Vector2(640, 582)
	var layout: Array = []
	var item_ids: Array = scene.island.items.keys()
	item_ids.sort_custom(func(a,b): return scene.island.items[a].size > scene.island.items[b].size)
	for id in item_ids:
		var placed := false
		for j in range(30):
			var grid := Vector2i(j % 6, j / 6)
			if scene.fits(id, grid):
				layout.append({"id": id, "col": grid.x, "row": grid.y, "flipped": false})
				scene.set_furniture(layout)
				placed = true
				break
		verify(placed, "无法放下 " + id)
	scene._sync({"zone": "home", "paused": false, "mode": "walk", "night": false,
		"signs": true, "reduced": false, "selected": "", "received": [], "layout": layout})
	await process_frame
	verify(scene.objects.size() == 16, "动物和礼物数量")
	verify(scene.furniture.size() == 20, "满庭院")
	verify(scene.navigation.can_stand(scene.player), "出生点被堵住")
	for obj in scene.objects + scene.furniture:
		check_route(scene, obj.at + Vector2(0, 16), obj.kind + " / " + obj.id)
	for id in scene.island.play:
		scene._receive([JSON.stringify({"type":"play", "id":id})])
		for step in range(300):
			scene._process(1.0 / 30)
			if not scene.ride.is_empty():
				break
		verify(scene.ride == id, "没有开始互动 " + id)
		for step in range(120):
			scene._process(1.0 / 30)
		verify(scene.ride.is_empty(), "互动没有结束 " + id)
	for pair in [["bridge",640,330], ["sea",320,89], ["gate",636,369], ["road",640,482],
			["woods",103,431], ["shop",526,857], ["rock",1036,656]]:
		var result: String = scene._sight(Vector2(pair[1],pair[2]))
		verify(result == pair[0], "风景 %s 识别为 %s" % [pair[0], result])
	for friend in scene.island.friends:
		var npc: Dictionary = scene.island.friends[friend]
		scene._walk_to(Vector2(npc.x,npc.y) + scene.ARRIVAL[friend])
		for step in range(360):
			scene._process(1.0 / 30)
			if scene.path.is_empty():
				break
		verify(scene.zone == friend, "自由走到 " + friend)
		scene._walk_to(scene.HOME)
		for step in range(360):
			scene._process(1.0 / 30)
			if scene.path.is_empty():
				break
		verify(scene.zone == "home", "从 %s 走回家" % friend)
	var spot: Vector2 = scene.player
	var state := {"zone": "home", "paused": false, "mode": "pond", "night": true,
		"signs": true, "reduced": false, "selected": "", "received": [], "layout": layout,
		"pond": {"sun": false, "water": true, "ripples": 1}}
	scene._sync(state)
	verify(scene.pond.visible and scene.pond.water and not scene.pond.sun, "先点水")
	state.pond.sun = true
	scene._sync(state)
	for step in range(50):
		scene._process(1.0 / 30)
	verify(scene.pond.sunrise == 1 and scene.pond.wave == scene.pond.DURATION, "倒影形成")
	state.pond.ripples += 1
	scene._sync(state)
	scene._process(0.05)
	var elapsed: float = scene.pond.wave
	state.paused = true
	scene._sync(state)
	scene._process(0.05)
	verify(elapsed == scene.pond.wave and elapsed < 0.1, "暂停时冻结波纹")
	state.paused = false
	state.mode = "walk"
	scene._sync(state)
	verify(not scene.pond.visible and scene.night and scene.player == spot, "回到原来的地点和时间")
	scene.queue_free()
	print("Star Island: 20 items, 4 friends, 10 actions, 8 crossings, sun pond. Errors: ", failures)
	quit(0 if failures == 0 else 1)
