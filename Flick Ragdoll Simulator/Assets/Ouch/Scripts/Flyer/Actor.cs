// A character in the world. Either posed (animation drives the bones) or limp
// (eleven rigid bodies on limited joints drive them). Flyers and the crowd share it.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Ouch
{
    public sealed class Actor : MonoBehaviour
    {
        public const int Pelvis = 0, Torso = 1, Head = 2, ArmUL = 3, ArmLL = 4, HandL = 5, ArmUR = 6, ArmLR = 7, HandR = 8, ThighL = 9, ShinL = 10, FootL = 11, ThighR = 12, ShinR = 13, FootR = 14, Core = 15;
        static readonly int[] bodyParts = { Pelvis, Torso, Head, ArmUL, ArmLL, ArmUR, ArmLR, ThighL, ShinL, ThighR, ShinR };
        public static readonly string[] PartNames = { "HIP", "RIBS", "SKULL", "LEFT ARM", "LEFT FOREARM", "LEFT HAND", "RIGHT ARM", "RIGHT FOREARM", "RIGHT HAND", "LEFT THIGH", "LEFT SHIN", "LEFT FOOT", "RIGHT THIGH", "RIGHT SHIN", "RIGHT FOOT" };
        static readonly float[] mass = { 8.6f, 13.5f, 4.8f, 2.0f, 1.8f, 0f, 2.0f, 1.8f, 0f, 4.4f, 3.7f, 0f, 4.4f, 3.7f, 0f };

        public FlyerModel Model { get; private set; }
        public Transform[] Bones { get; private set; }
        public Rigidbody[] Bodies { get; private set; }
        public bool Limp { get; private set; }
        public bool HasRagdoll { get { return Bodies != null; } }
        public SkinnedMeshRenderer Skin { get; private set; }
        /// <summary>The combed hair on top, where a flyer has any.</summary>
        public SkinnedMeshRenderer Hair { get; private set; }
        /// <summary>Only the flyer has a face that moves; the crowd is too far away.</summary>
        public Face Face { get; private set; }
        public readonly Vector3[] Prev = new Vector3[Core];
        public float TotalMass { get; private set; }
        readonly List<Collider> cols = new List<Collider>(); readonly List<BodyPart> parts = new List<BodyPart>(); int layer; bool hero; Jiggle jiggle; Quaternion[] scratch;
        System.Action<BodyPart, Collision> onHit;

        public static Actor Create(FlyerModel model, Transform parent, int layer, bool hero, bool low = false)
        {
            var go = new GameObject("Actor " + model.Id); go.transform.SetParent(parent, false); go.layer = layer; var a = go.AddComponent<Actor>(); a.Model = model; a.layer = layer; a.hero = hero;
            int n = model.Bind.Length; a.Bones = new Transform[n]; a.scratch = new Quaternion[n];
            for (int i = 0; i < n; i++)
            {
                var b = new GameObject(model.Names[i]) { layer = layer }.transform; bool nested = model.Parent[i] >= 0 && mass.Length > i && mass[i] <= 0f || i >= Core;
                b.SetParent(nested ? a.Bones[model.Parent[i]] : go.transform, false); a.Bones[i] = b; b.localPosition = nested ? model.Bind[i] - model.Bind[model.Parent[i]] : model.Bind[i];
            }
            model.Users++; a.Skin = a.Dress("skin", model.Mesh, model.Mat, low ? SkinQuality.Bone2 : SkinQuality.Bone4);
            if (model.Hair != null) { a.Hair = a.Dress("hair", model.Hair, model.HairMat, SkinQuality.Bone4); a.Hair.shadowCastingMode = ShadowCastingMode.Off; } // the simple hair below it already throws the shadow
            if (hero) { a.Face = new Face(a); for (int i = Core; i < n; i++) if (!Face.IsEye(model.Names[i])) { a.jiggle = new Jiggle(a); break; } } return a;
        }

        SkinnedMeshRenderer Dress(string label, Mesh mesh, Material mat, SkinQuality quality)
        {
            var go = new GameObject(label) { layer = layer }; go.transform.SetParent(transform, false); var r = go.AddComponent<SkinnedMeshRenderer>();
            r.sharedMesh = mesh; r.bones = Bones; r.rootBone = Bones[Pelvis]; r.sharedMaterial = mat; r.localBounds = new Bounds(Vector3.zero, new Vector3(3.2f, 3.4f, 3.2f)); r.quality = quality; r.updateWhenOffscreen = false;
            r.lightProbeUsage = LightProbeUsage.Off; r.reflectionProbeUsage = ReflectionProbeUsage.Off; r.shadowCastingMode = ShadowCastingMode.On; return r;
        }
        /// <summary>Materials of its own for the gallery and the title, where the lamp is fixed to the camera.</summary>
        public void Studio()
        {
            studio = new Material(Model.Mat); studio.SetFloat("_Studio", 1f); Skin.sharedMaterial = studio; Skin.shadowCastingMode = ShadowCastingMode.Off;
            if (Hair != null) { studioHair = new Material(Model.HairMat); studioHair.SetFloat("_Studio", 1f); Hair.sharedMaterial = studioHair; }
        }
        Material studio, studioHair;

        public void OnHit(System.Action<BodyPart, Collision> cb) { onHit = cb; foreach (var p in parts) p.Hit = cb; }

        // ------------------------------------------------------------------ posing
        /// <summary>Place the whole body: pelvis position, facing, and one local rotation per bone.</summary>
        public void SetPose(Vector3 pelvis, Quaternion facing, Quaternion[] local)
        {
            var bind = Model.Bind; Quaternion q = facing * local[Pelvis]; scratch[0] = q; Bones[0].SetPositionAndRotation(pelvis, q);
            for (int i = 1; i < Bones.Length; i++)
            {
                int p = Model.Parent[i]; Quaternion l = i < local.Length ? local[i] : Quaternion.identity;
                if (i >= Core || mass[i] <= 0f) { Bones[i].localRotation = l; scratch[i] = scratch[p] * l; continue; }
                scratch[i] = scratch[p] * l; Bones[i].SetPositionAndRotation(Bones[p].position + scratch[p] * (bind[i] - bind[p]), scratch[i]);
            }
        }
        /// <summary>Lowest sole height for the current pose, so feet can be planted.</summary>
        public float SoleY() { float a = Bones[FootL].position.y, b = Bones[FootR].position.y; return Mathf.Min(a, b) - Model.Bind[FootL].y; }
        public Vector3 Centre { get { return Bones[Pelvis].position; } }
        public Vector3 HeadPos { get { return Bones[Head].TransformPoint(new Vector3(0f, 0.14f, 0f)); } }

        // ------------------------------------------------------------------ ragdoll
        /// <summary>Builds bodies, shapes and joints. The crowd only pays for this when someone gets hit.</summary>
        public void BuildRagdoll()
        {
            if (Bodies != null) return; Bodies = new Rigidbody[Core]; var tune = OuchGame.Tune; TotalMass = 0f;
            var keepP = new Vector3[Core]; var keepQ = new Quaternion[Core]; for (int i = 0; i < Core; i++) { keepP[i] = Bones[i].position; keepQ[i] = Bones[i].rotation; }
            foreach (int i in bodyParts)
            {
                var rb = Bones[i].gameObject.AddComponent<Rigidbody>(); Bodies[i] = rb; rb.isKinematic = true; rb.mass = mass[i]; TotalMass += mass[i]; rb.SetDamping(tune.airDrag, tune.airSpinDrag); rb.maxAngularVelocity = tune.maxBodySpin; rb.maxDepenetrationVelocity = 5f;
                rb.solverIterations = hero ? 16 : 8; rb.solverVelocityIterations = hero ? 4 : 1; rb.sleepThreshold = hero ? 0f : 0.02f;
                var part = Bones[i].gameObject.AddComponent<BodyPart>(); part.Owner = this; part.Index = i; part.Hit = onHit; parts.Add(part);
            }
            foreach (var s in Model.Shapes)
            {
                var go = new GameObject("shape") { layer = layer }; go.transform.SetParent(Bones[s.part], false); go.transform.localPosition = s.centre; go.transform.localRotation = s.rot; Collider c;
                if (s.kind == 2) { var x = go.AddComponent<SphereCollider>(); x.radius = s.size.x * 0.5f; c = x; }
                else if (s.kind == 1) { var x = go.AddComponent<BoxCollider>(); x.size = s.size; c = x; }
                else { var x = go.AddComponent<CapsuleCollider>(); x.radius = s.size.x * 0.5f; x.height = s.size.y; c = x; }
                Compat.Surface(c, tune.ragdollFriction, tune.ragdollBounce, true); c.enabled = false; cols.Add(c);
            }
            // The joints take their rest angle from the pose they are made in, so put
            // shoulders and hips mid-range first: the limits then swing evenly both ways.
            var mid = new Quaternion[Core]; for (int i = 0; i < Core; i++) mid[i] = Quaternion.identity;
            mid[ArmUL] = Quaternion.Euler(-30f, 0f, -52f); mid[ArmUR] = Quaternion.Euler(-30f, 0f, 52f); mid[ThighL] = Quaternion.Euler(-34f, 0f, -10f); mid[ThighR] = Quaternion.Euler(-34f, 0f, 10f);
            SetPose(keepP[0], Quaternion.identity, mid);
            Physics.SyncTransforms();
            Hinge(Torso, Pelvis, -22f, 48f, 32f, 28f); Hinge(Head, Torso, -42f, 42f, 52f, 34f);
            Ball(ArmUL, Torso, ArmLL, 48f, 88f); Ball(ArmUR, Torso, ArmLR, 48f, 88f); Hinge(ArmLL, ArmUL, -142f, 3f, 12f, 8f); Hinge(ArmLR, ArmUR, -142f, 3f, 12f, 8f);
            Ball(ThighL, Pelvis, ShinL, 22f, 62f); Ball(ThighR, Pelvis, ShinR, 22f, 62f); Hinge(ShinL, ThighL, -3f, 138f, 7f, 5f); Hinge(ShinR, ThighR, -3f, 138f, 7f, 5f);
            for (int i = 0; i < Core; i++) if (Bodies[i] != null) Bones[i].SetPositionAndRotation(keepP[i], keepQ[i]);
            Physics.SyncTransforms();
        }

        ConfigurableJoint Joint(int child, int parent, Vector3 axis, Vector3 second)
        {
            var j = Bones[child].gameObject.AddComponent<ConfigurableJoint>(); j.autoConfigureConnectedAnchor = true; j.anchor = Vector3.zero; j.axis = axis; j.secondaryAxis = second; j.connectedBody = Bodies[parent];
            j.xMotion = j.yMotion = j.zMotion = ConfigurableJointMotion.Locked; j.angularXMotion = j.angularYMotion = j.angularZMotion = ConfigurableJointMotion.Limited;
            j.projectionMode = JointProjectionMode.PositionAndRotation; j.projectionDistance = 0.05f; j.projectionAngle = 12f; j.enablePreprocessing = false; j.enableCollision = false;
            j.rotationDriveMode = RotationDriveMode.Slerp; j.slerpDrive = new JointDrive { positionSpring = 0f, positionDamper = OuchGame.Tune.jointDamping, maximumForce = 60f }; return j;
        }
        /// <summary>Bends mostly about the body's side-to-side axis (knees, elbows, spine, neck). Angles are the child's own.</summary>
        void Hinge(int child, int parent, float min, float max, float twist, float side)
        {
            var j = Joint(child, parent, Vector3.right, Vector3.up); // a joint measures the parent against the child, so the range flips sign
            j.lowAngularXLimit = new SoftJointLimit { limit = -max }; j.highAngularXLimit = new SoftJointLimit { limit = -min }; j.angularYLimit = new SoftJointLimit { limit = twist }; j.angularZLimit = new SoftJointLimit { limit = side };
        }
        /// <summary>Shoulders and hips: a cone around the limb, with limited twist.</summary>
        void Ball(int child, int parent, int next, float twist, float cone)
        {
            Vector3 along = (Model.Bind[next] - Model.Bind[child]).normalized; var j = Joint(child, parent, along, Vector3.Cross(along, Vector3.right).normalized);
            j.lowAngularXLimit = new SoftJointLimit { limit = -twist }; j.highAngularXLimit = new SoftJointLimit { limit = twist }; j.angularYLimit = new SoftJointLimit { limit = cone }; j.angularZLimit = new SoftJointLimit { limit = cone };
        }

        /// <summary>Hand the body over to physics from exactly the pose it is in.</summary>
        public void GoLimp(Vector3 velocity, Vector3 spin, float jitter)
        {
            BuildRagdoll(); Physics.SyncTransforms(); Limp = true;
            for (int i = 0; i < cols.Count; i++) cols[i].enabled = true;
            foreach (int i in bodyParts)
            {
                var rb = Bodies[i]; rb.isKinematic = false; rb.interpolation = RigidbodyInterpolation.Interpolate; rb.collisionDetectionMode = hero ? CollisionDetectionMode.ContinuousDynamic : CollisionDetectionMode.Discrete;
                Vector3 arm = rb.worldCenterOfMass - Bodies[Pelvis].worldCenterOfMass; rb.SetVel(velocity + Vector3.Cross(spin, arm)); rb.SetSpin(spin + Random.insideUnitSphere * jitter); Prev[i] = velocity; rb.WakeUp();
            }
        }
        public void GoStiff()
        {
            if (Bodies == null) { Limp = false; return; } Limp = false;
            foreach (int i in bodyParts) { var rb = Bodies[i]; rb.SetVel(Vector3.zero); rb.SetSpin(Vector3.zero); rb.interpolation = RigidbodyInterpolation.None; rb.collisionDetectionMode = CollisionDetectionMode.Discrete; rb.isKinematic = true; }
            for (int i = 0; i < cols.Count; i++) cols[i].enabled = false;
        }
        /// <summary>Hold the body still in place without switching its shapes off (a downed bystander far away).</summary>
        public void Freeze() { if (Bodies == null) return; foreach (int i in bodyParts) { Bodies[i].SetVel(Vector3.zero); Bodies[i].SetSpin(Vector3.zero); Bodies[i].isKinematic = true; } }

        public void Remember()
        {
            if (!Limp) return; var t = OuchGame.Tune;
            foreach (int i in bodyParts)
            {
                var rb = Bodies[i]; Vector3 v = rb.Vel(); float s = v.magnitude; if (s > t.maxBodySpeed) { v *= t.maxBodySpeed / s; rb.SetVel(v); } Prev[i] = v;
            }
        }
        public Vector3 Velocity { get { return Limp ? Bodies[Pelvis].Vel() : Vector3.zero; } }
        public Vector3 MeanVelocity { get { if (!Limp) return Vector3.zero; Vector3 v = Vector3.zero; foreach (int i in bodyParts) v += Bodies[i].Vel() * mass[i]; return v / TotalMass; } }
        /// <summary>Adds velocity to every part: steering, wind, water, blasts.</summary>
        public void Push(Vector3 dv) { if (!Limp) return; foreach (int i in bodyParts) Bodies[i].AddForce(dv, ForceMode.VelocityChange); }
        public void SetVelocity(Vector3 v) { if (!Limp) return; foreach (int i in bodyParts) Bodies[i].SetVel(v); }
        public void Spin(int part, Vector3 dw) { if (Limp && Bodies[part] != null) Bodies[part].AddTorque(dw, ForceMode.VelocityChange); }
        public void Teleport(Vector3 pelvis, bool stop)
        {
            if (Bodies == null) return; Vector3 d = pelvis - Bodies[Pelvis].position;
            foreach (int i in bodyParts) { var rb = Bodies[i]; Vector3 p = rb.position + d; Bones[i].position = p; rb.position = p; if (stop) { rb.SetVel(Vector3.zero); rb.SetSpin(Vector3.zero); } }
            Physics.SyncTransforms();
        }
        /// <summary>Out of sight and out of touch: inside a lift, a tunnel or a cannon.</summary>
        public void Vanish(bool gone) { Skin.enabled = !gone; if (Hair != null) Hair.enabled = !gone; if (Bodies != null && gone != vanished) foreach (int i in bodyParts) if (Bodies[i] != null) Bodies[i].detectCollisions = !gone; vanished = gone; } bool vanished; public bool Gone { get { return vanished; } }
        public static int[] BodyParts { get { return bodyParts; } }
        public static float PartMass(int i) { return mass[i]; }

        /// <summary>Swing one limb towards a world direction, the way a stunt performer holds a shape in the air.</summary>
        public void PointBone(int part, Vector3 restDir, Vector3 want, float rate, float strength)
        {
            var rb = Bodies[part]; Vector3 cur = rb.rotation * restDir; Vector3 ax = Vector3.Cross(cur, want); float s = ax.magnitude, ang = Mathf.Atan2(s, Vector3.Dot(cur, want));
            int pa = part == Head || part == ArmUL || part == ArmUR ? Torso : part == Torso || part == ThighL || part == ThighR ? Pelvis : part == Pelvis ? -1 : Model.Parent[part];
            Vector3 w = pa >= 0 ? Bodies[pa].angularVelocity : Vector3.zero; if (s > 1e-4f) w += ax * (Mathf.Min(1f, ang) * rate / s);
            rb.AddTorque((w - rb.angularVelocity) * strength, ForceMode.VelocityChange);
        }

        void LateUpdate()
        {
            if (jiggle != null) jiggle.Step(Time.deltaTime); if (Face != null) Face.Step(Time.timeScale > 0f ? Time.deltaTime : Time.unscaledDeltaTime);
            if (Hair != null) { float rush = Limp ? Velocity.magnitude : Face != null ? Face.Rush.magnitude : 0f; wind = Mathf.MoveTowards(wind, Mathf.Clamp01((rush - 2f) / 22f), Time.deltaTime * 3f); Hair.sharedMaterial.SetFloat(IdWind, wind); }
        }
        float wind; static readonly int IdWind = Shader.PropertyToID("_Wind");
        void OnDestroy() { if (Model != null) Model.Users--; if (Face != null) Face.Close(); if (studio != null) Destroy(studio); if (studioHair != null) Destroy(studioHair); }
        public void ResetJiggle() { if (jiggle != null) jiggle.Reset(); }
    }

    /// <summary>Forwards collisions from one body part to its owner.</summary>
    public sealed class BodyPart : MonoBehaviour
    {
        [System.NonSerialized] public Actor Owner; [System.NonSerialized] public int Index; [System.NonSerialized] public System.Action<BodyPart, Collision> Hit; [System.NonSerialized] public float LastLanding = -99f;
        void OnCollisionEnter(Collision c) { if (Hit != null) Hit(this, c); }
    }

    /// <summary>Light springy bones for long hair, ponytails, coat tails and skirts. They slide over the head, neck, shoulders and body instead of passing through.</summary>
    public sealed class Jiggle
    {
        struct Limb { public int bone; public Vector3 a, b; public float r; }
        readonly Actor a; readonly int[] idx; readonly Vector3[] tip, vel; readonly float[] len; readonly Limb[] body; readonly float[] near, nearMid; bool ready;
        public Jiggle(Actor actor)
        {
            a = actor; int n = 0; for (int i = Actor.Core; i < a.Bones.Length; i++) if (!Face.IsEye(a.Model.Names[i])) n++; idx = new int[n]; for (int i = Actor.Core, k = 0; i < a.Bones.Length; i++) if (!Face.IsEye(a.Model.Names[i])) idx[k++] = i; tip = new Vector3[n]; vel = new Vector3[n]; len = new float[n];
            var B = a.Model.Bind; for (int i = 0; i < n; i++) len[i] = Mathf.Max(0.05f, (a.Model.Tip[idx[i]] - B[idx[i]]).magnitude);
            // the body as a few round shapes, taken from the ragdoll
            var l = new List<Limb>();
            foreach (var s in a.Model.Shapes)
            {
                if (s.kind == 2) l.Add(new Limb { bone = s.part, a = s.centre, b = s.centre, r = s.size.x * 0.5f + 0.012f });
                else if (s.kind == 1 && s.part <= Actor.Torso) { float r = Mathf.Max(0.05f, s.size.z * 0.5f), x = Mathf.Max(0f, s.size.x * 0.5f - r), y = Mathf.Max(0f, s.size.y * 0.5f - r); foreach (float sx in new[] { -x, x }) l.Add(new Limb { bone = s.part, a = s.centre + new Vector3(sx, -y, 0f), b = s.centre + new Vector3(sx, y, 0f), r = r }); }
                else if (s.kind == 0 && (s.part == Actor.ArmUL || s.part == Actor.ArmUR || s.part == Actor.ThighL || s.part == Actor.ThighR)) { float r = s.size.x * 0.5f; Vector3 h = s.rot * Vector3.up * Mathf.Max(0f, s.size.y * 0.5f - r); l.Add(new Limb { bone = s.part, a = s.centre - h, b = s.centre + h, r = r + 0.006f }); }
            }
            l.Add(new Limb { bone = Actor.Torso, a = B[Actor.Head] - B[Actor.Torso] + Vector3.down * 0.05f, b = B[Actor.Head] - B[Actor.Torso] + Vector3.up * 0.04f, r = 0.062f });
            l.Add(new Limb { bone = Actor.Torso, a = B[Actor.ArmUL] - B[Actor.Torso], b = B[Actor.ArmUR] - B[Actor.Torso], r = 0.07f });
            // whatever already lies closer than that at rest may stay as close as it is
            body = l.ToArray(); near = new float[n * body.Length]; nearMid = new float[near.Length];
            for (int i = 0; i < n; i++) for (int k = 0; k < body.Length; k++) { Vector3 o = B[body[k].bone], t = a.Model.Tip[idx[i]], m = (t + B[idx[i]]) * 0.5f; near[i * body.Length + k] = Mathf.Min(body[k].r, (t - Closest(o + body[k].a, o + body[k].b, t)).magnitude * 0.98f); nearMid[i * body.Length + k] = Mathf.Min(body[k].r, (m - Closest(o + body[k].a, o + body[k].b, m)).magnitude * 0.98f); }
        }
        static Vector3 Closest(Vector3 p, Vector3 q, Vector3 x) { Vector3 d = q - p; float s = d.sqrMagnitude; return s < 1e-8f ? p : p + d * Mathf.Clamp01(Vector3.Dot(x - p, d) / s); }
        public void Reset() { ready = false; }
        public void Step(float dt)
        {
            if (dt <= 0f) return; dt = Mathf.Min(dt, 0.033f);
            for (int i = 0; i < idx.Length; i++)
            {
                var b = a.Bones[idx[i]]; Vector3 rest = (a.Model.Tip[idx[i]] - a.Model.Bind[idx[i]]).normalized, root = b.position; Vector3 homeDir = b.parent.rotation * rest, home = root + homeDir * len[i];
                if (!ready || (tip[i] - home).sqrMagnitude > 4f) { tip[i] = home; vel[i] = Vector3.zero; }
                // standing upright the hair hangs the way it was modelled; tilted, it falls towards the ground
                vel[i] += ((home - tip[i]) * 90f + (Vector3.down + b.parent.rotation * Vector3.up) * (22f * len[i])) * dt; vel[i] *= Mathf.Exp(-6.5f * dt); tip[i] += vel[i] * dt;
                Vector3 d = tip[i] - root; if (d.sqrMagnitude < 1e-6f) d = homeDir; d = Vector3.RotateTowards(homeDir, d.normalized, 0.95f, 0f); tip[i] = root + d * len[i];
                for (int pass = 0; pass < 2; pass++)
                {
                    bool moved = false;
                    for (int k = 0; k < body.Length; k++)
                    {
                        var c = body[k]; var t = a.Bones[c.bone]; Vector3 p = t.position + t.rotation * c.a, q = t.position + t.rotation * c.b; int at = i * body.Length + k;
                        Vector3 o = tip[i] - Closest(p, q, tip[i]); float m = o.magnitude; if (m < near[at] && m > 1e-5f) { o /= m; tip[i] += o * (near[at] - m); float v = Vector3.Dot(vel[i], o); if (v < 0f) vel[i] -= o * v; moved = true; }
                        Vector3 mid = (tip[i] + root) * 0.5f; o = mid - Closest(p, q, mid); m = o.magnitude; if (m < nearMid[at] && m > 1e-5f) { o /= m; tip[i] += o * ((nearMid[at] - m) * 1.6f); moved = true; }
                    }
                    if (!moved) break; d = tip[i] - root; if (d.sqrMagnitude > 1e-6f) tip[i] = root + d.normalized * len[i];
                }
                d = (tip[i] - root).normalized; b.rotation = Quaternion.FromToRotation(homeDir, d) * b.parent.rotation;
            }
            ready = true;
        }
    }
}
