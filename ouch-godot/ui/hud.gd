## Minimal in-game HUD: the pull meter, the speed readout and one line of prompt.
## Built in code so there is no imported scene to keep in sync.
class_name HudLayer
extends CanvasLayer

var _hint: Label
var _speed: Label
var _power_label: Label
var _bar_bg: ColorRect
var _bar_fill: ColorRect
var _accent: Color = Color(1.0, 0.78, 0.24)


func _ready() -> void:
	layer = 2

	_hint = _label(Vector2(0, 24), 30)
	_hint.text = "Drag to pull back  ·  release to fly"
	_hint.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

	_speed = _label(Vector2(28, 0), 34)
	_speed.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_speed.position = Vector2(28, -110)

	_power_label = _label(Vector2(0, 0), 22)
	_power_label.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	_power_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_power_label.position = Vector2(0, -78)

	_bar_bg = ColorRect.new()
	_bar_bg.color = Color(0.05, 0.06, 0.08, 0.55)
	_bar_bg.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	_bar_bg.offset_left = 120
	_bar_bg.offset_right = -120
	_bar_bg.offset_top = -58
	_bar_bg.offset_bottom = -48
	add_child(_bar_bg)

	_bar_fill = ColorRect.new()
	_bar_fill.color = _accent
	_bar_fill.position = Vector2(2, 2)
	_bar_fill.size = Vector2(0, 6)
	_bar_bg.add_child(_bar_fill)


func _label(pos: Vector2, size: int) -> Label:
	var l := Label.new()
	l.position = pos
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", Color(1, 1, 1, 0.95))
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.55))
	l.add_theme_constant_override("shadow_offset_x", 0)
	l.add_theme_constant_override("shadow_offset_y", 2)
	add_child(l)
	return l


func set_aim(power: float, speed: float, aimed: bool) -> void:
	var width: float = maxf(0.0, _bar_bg.size.x - 4.0)
	_bar_fill.size = Vector2(width * clampf(power, 0.0, 1.0), 6)
	_bar_fill.position = Vector2(2, 2)
	_bar_fill.color = Color(0.35, 0.85, 0.45).lerp(Color(0.95, 0.25, 0.2), clampf(power, 0.0, 1.0))
	_power_label.text = "%d%%  ·  %d m/s" % [roundi(power * 100.0), roundi(speed)]
	_speed.text = ""
	if not aimed:
		_hint.text = "Drag to pull back  ·  release to fly"


func set_flight(speed: float, height: float) -> void:
	_hint.text = "Drag to steer"
	_speed.text = "%d m/s" % roundi(speed)
	_power_label.text = "%d m up" % roundi(height)


func set_landed(distance: float) -> void:
	_hint.text = "Tap to go again"
	_speed.text = ""
	_power_label.text = "%d m" % roundi(distance)
