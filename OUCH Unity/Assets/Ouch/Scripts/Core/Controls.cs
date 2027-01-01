// Touch, mouse and keyboard in one place. Works with either of Unity's input
// back ends, whichever the project has switched on.
using System.Collections.Generic;
using UnityEngine;
#if ENABLE_INPUT_SYSTEM && OUCH_INPUTSYSTEM
using UnityEngine.InputSystem;
#endif

namespace Ouch
{
    public enum PointerPhase { Down, Move, Up }
    public struct Pointer { public int id; public Vector2 pos; public PointerPhase phase; public bool cancelled; }
    public struct Keys { public Vector2 stick; public bool grab, pose, poseUp, lunge, retry, back; }

    public static class Controls
    {
        static readonly List<Pointer> list = new List<Pointer>(); static bool mouseDown; static int frame = -1;

        /// <summary>This frame's fingers (or the mouse). Safe to ask for more than once a frame.</summary>
        public static List<Pointer> Pointers()
        {
            if (frame == Time.frameCount) return list; frame = Time.frameCount; list.Clear();
#if ENABLE_LEGACY_INPUT_MANAGER
            for (int i = 0; i < Input.touchCount; i++) { var t = Input.GetTouch(i); list.Add(new Pointer { id = t.fingerId, pos = t.position, cancelled = t.phase == UnityEngine.TouchPhase.Canceled, phase = t.phase == UnityEngine.TouchPhase.Began ? PointerPhase.Down : t.phase == UnityEngine.TouchPhase.Ended || t.phase == UnityEngine.TouchPhase.Canceled ? PointerPhase.Up : PointerPhase.Move }); }
            if (Input.touchCount == 0) Mouse(Input.GetMouseButton(0), Input.mousePosition);
#elif ENABLE_INPUT_SYSTEM && OUCH_INPUTSYSTEM
            bool any = false; var ts = Touchscreen.current;
            if (ts != null) foreach (var t in ts.touches) { var ph = t.phase.ReadValue(); if (ph == UnityEngine.InputSystem.TouchPhase.None) continue; any = true; list.Add(new Pointer { id = t.touchId.ReadValue(), pos = t.position.ReadValue(), cancelled = ph == UnityEngine.InputSystem.TouchPhase.Canceled, phase = ph == UnityEngine.InputSystem.TouchPhase.Began ? PointerPhase.Down : ph == UnityEngine.InputSystem.TouchPhase.Ended || ph == UnityEngine.InputSystem.TouchPhase.Canceled ? PointerPhase.Up : PointerPhase.Move }); }
            if (!any && UnityEngine.InputSystem.Mouse.current != null) Mouse(UnityEngine.InputSystem.Mouse.current.leftButton.isPressed, UnityEngine.InputSystem.Mouse.current.position.ReadValue());
#endif
            return list;
        }
        static void Mouse(bool down, Vector2 pos) { if (down && !mouseDown) list.Add(new Pointer { id = 1000, pos = pos, phase = PointerPhase.Down }); else if (down) list.Add(new Pointer { id = 1000, pos = pos, phase = PointerPhase.Move }); else if (mouseDown) list.Add(new Pointer { id = 1000, pos = pos, phase = PointerPhase.Up }); mouseDown = down; }

        public static Keys Read()
        {
            var k = new Keys();
#if ENABLE_LEGACY_INPUT_MANAGER
            k.stick = new Vector2((Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow) ? 1f : 0f) - (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow) ? 1f : 0f), (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow) ? 1f : 0f) - (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow) ? 1f : 0f));
            k.grab = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.G); k.pose = Input.GetKeyDown(KeyCode.E); k.poseUp = Input.GetKeyUp(KeyCode.E); k.lunge = Input.GetKeyDown(KeyCode.Space); k.retry = Input.GetKeyDown(KeyCode.R); k.back = Input.GetKeyDown(KeyCode.Escape);
#elif ENABLE_INPUT_SYSTEM && OUCH_INPUTSYSTEM
            var b = Keyboard.current; if (b != null) { k.stick = new Vector2((b.dKey.isPressed || b.rightArrowKey.isPressed ? 1f : 0f) - (b.aKey.isPressed || b.leftArrowKey.isPressed ? 1f : 0f), (b.wKey.isPressed || b.upArrowKey.isPressed ? 1f : 0f) - (b.sKey.isPressed || b.downArrowKey.isPressed ? 1f : 0f)); k.grab = b.leftShiftKey.isPressed || b.gKey.isPressed; k.pose = b.eKey.wasPressedThisFrame; k.poseUp = b.eKey.wasReleasedThisFrame; k.lunge = b.spaceKey.wasPressedThisFrame; k.retry = b.rKey.wasPressedThisFrame; k.back = b.escapeKey.wasPressedThisFrame; }
#endif
            return k;
        }
    }
}
