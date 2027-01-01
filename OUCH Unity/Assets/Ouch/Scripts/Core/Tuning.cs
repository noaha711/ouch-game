// Every gameplay number in one place, carried over from the web game's config.js.
// The live values sit on the OUCH object in the scene, so you can change them in
// the Inspector while the game is running.
using System;
using UnityEngine;

namespace Ouch
{
    [Serializable]
    public class Tuning
    {
        [Header("World")]
        public float gravity = -11.5f;
        public float physicsStep = 0.01f;

        [Header("Slingshot")]
        public float minSpeed = 3.2f;
        public float maxSpeed = 38f;
        public float powerCurve = 0.8f;
        public float yawRange = 0.8f;
        public float yawDeadzone = 0.15f;
        public float pitchBase = 0.5f;
        public float pitchSpread = 0.55f;
        public float pitchDeadzone = 0.12f;
        public float pitchMin = -0.3f;
        public float pitchMax = 1.0f;
        public float pouchPull = 1.05f;
        public float dragFraction = 0.4f;
        public float launchSpin = 2.2f;
        public float launchJitter = 1.2f;

        [Header("Air control")]
        public float steerAccel = 5.5f;
        public float liftAccel = 4.4f;
        public float steerMaxSpeed = 52f;
        public float airDrag = 0.2f;
        public float airSpinDrag = 0.42f;

        [Header("Ouch meter")]
        public int ouchMax = 4;
        public int[] refund = { 4, 2, 1, 0 };
        public float[] lungePower = { 1.5f, 1.08f, 0.76f, 0.5f };
        public float lungeImpulse = 3.4f;
        public float lungeHop = 0.5f;
        public float bounceStart = 3.05f;
        public float bounceFalloff = 0.74f;
        public float bounceFloor = 0.16f;
        public float bounceCap = 6.5f;
        public float worldRefundSpeed = 2.6f;
        public float worldRefundCooldown = 1.6f;
        public float idleSeconds = 10f;
        public float graceSeconds = 6f;

        [Header("Ragdoll")]
        public float ragdollFriction = 0.3f;
        public float ragdollBounce = 0.16f;
        [Tooltip("Share of a hard landing's speed that comes back as a bounce, and how much of the glide goes on into a tumble")] public float landingBounce = 0.22f, landingTumble = 0.5f;
        public float maxBodySpeed = 55f;
        public float maxBodySpin = 19f;
        [Tooltip("How strongly the limbs hold the flight pose")] public float poseStrength = 0.42f;
        [Tooltip("Joint stiffness: higher is less floppy")] public float jointDamping = 1.6f;

        [Header("Grab")]
        public float grabSeconds = 2.2f;
        public float grabForce = 2600f;

        [Header("Impacts")]
        public float hitCooldown = 0.3f;
        public float minImpactSpeed = 1.4f;
        public float freezeTime = 0.07f;
        public float slowMoScale = 0.22f;
        public float slowMoTime = 0.55f;

        [Header("Blasts")]
        public float blastRadius = 4.95f;
        public float blastPower = 21f;
        public float blastPropRadius = 6.6f;
        public float blastPropPower = 9.5f;
        public float blastPropMaxSpeed = 5.5f;
        public float blastUp = 0.62f;
        public float chainRadius = 6.82f;
        public float chainDelay = 0.09f;

        /// <summary>Release speed for a pull of 0..1.</summary>
        public float LaunchSpeed(float power, float levelScale)
        {
            return minSpeed + (maxSpeed * levelScale - minSpeed) * Mathf.Pow(Mathf.Clamp01(power), powerCurve);
        }

        static float Dead(float u, float d) { float a = Mathf.Abs(Mathf.Clamp(u, -1f, 1f)); return a <= d ? 0f : Mathf.Sign(u) * (a - d) / (1f - d); }

        /// <summary>Turns a thumb drag into power, yaw and pitch. Pull back and down to fly up and forward.</summary>
        public void Aim(Vector2 drag, float reach, out float power, out float yaw, out float pitch)
        {
            float len = drag.magnitude; power = Mathf.Clamp01(len / Mathf.Max(1f, reach)); yaw = 0f; pitch = pitchBase;
            if (len < 1e-3f) return;
            Vector2 u = drag / len;
            yaw = -Dead(u.x, yawDeadzone) * yawRange;
            pitch = Mathf.Clamp(pitchBase + Dead(-u.y, pitchDeadzone) * pitchSpread, pitchMin, pitchMax);
        }

        public static Vector3 Direction(float yaw, float pitch)
        {
            float c = Mathf.Cos(pitch); return new Vector3(c * Mathf.Sin(yaw), Mathf.Sin(pitch), c * Mathf.Cos(yaw));
        }
    }
}
