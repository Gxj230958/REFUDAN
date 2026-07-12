"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

/**
 * Auth mascot scene — ported from the reference project's auth_scene.js.
 *
 * Four characters watch the cursor, blink on a random timer, glance at each
 * other while the user types, and shift into a "group glance" when the password
 * is revealed. The purple character grows/leans while a field is focused and the
 * password is hidden. The form drives the interaction state through
 * AuthSceneContext so the visuals react to real input.
 */

type FieldType = "text" | "password" | null;

interface AuthSceneState {
  setActiveField: (type: FieldType) => void;
  setPasswordVisible: (visible: boolean) => void;
  activeField: FieldType;
  passwordVisible: boolean;
  lookAtEachOther: boolean;
}

const AuthSceneContext = createContext<AuthSceneState | null>(null);

export function useAuthScene() {
  return useContext(AuthSceneContext);
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

type CharType = "orange" | "purple" | "charcoal" | "gold";

const CHARACTERS: Array<{ type: CharType; className: string; faceClass: string; eyes: "dot" | "white" | "compact"; mouth?: boolean }> = [
  { type: "orange", className: "auth-character--orange", faceClass: "auth-character__face--orange", eyes: "dot" },
  { type: "purple", className: "auth-character--purple", faceClass: "auth-character__face--purple", eyes: "white" },
  { type: "charcoal", className: "auth-character--charcoal", faceClass: "auth-character__face--charcoal", eyes: "compact" },
  { type: "gold", className: "auth-character--gold", faceClass: "auth-character__face--gold", eyes: "dot", mouth: true },
];

const GLANCE_FACE: Record<CharType, string> = {
  orange: "translate(6px, -2px)",
  purple: "translate(-4px, -8px)",
  charcoal: "translate(-5px, -2px)",
  gold: "translate(-5px, -2px)",
};

const GLANCE_PUPIL: Record<CharType, [number, number]> = {
  orange: [4, -1],
  purple: [-3, -4],
  charcoal: [-4, -1],
  gold: [-4, -1],
};

export function AuthSceneProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [activeField, setActiveFieldState] = useState<FieldType>(null);
  const [passwordVisible, setPasswordVisibleState] = useState(false);
  const [lookAtEachOther, setLookAtEachOther] = useState(false);
  const typingTimer = useRef<number | null>(null);

  const api = useMemo<AuthSceneState>(
    () => ({
      setActiveField: (type) => {
        setActiveFieldState(type);
        setLookAtEachOther(true);
        if (typingTimer.current) window.clearTimeout(typingTimer.current);
        typingTimer.current = window.setTimeout(() => setLookAtEachOther(false), 850);
      },
      setPasswordVisible: (visible) => setPasswordVisibleState(visible),
      activeField,
      passwordVisible,
      lookAtEachOther,
    }),
    [activeField, passwordVisible, lookAtEachOther],
  );

  useEffect(() => {
    return () => {
      if (typingTimer.current) window.clearTimeout(typingTimer.current);
    };
  }, []);

  return <AuthSceneContext.Provider value={api}>{children}</AuthSceneContext.Provider>;
}

/**
 * The mascot stage. Rendered wherever you want the characters to live (e.g.
 * inside the hero column), independently of the form. Reads interaction state
 * from AuthSceneContext, so it must be placed within an <AuthSceneProvider>.
 */
export function AuthMascots({ mode }: { mode: "login" | "register" }) {
  const scene = useAuthScene();
  const activeField = scene?.activeField ?? null;
  const passwordVisible = scene?.passwordVisible ?? false;
  const lookAtEachOther = scene?.lookAtEachOther ?? false;
  const stageRef = useRef<HTMLDivElement>(null);
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState<Record<CharType, boolean>>({
    orange: false,
    purple: false,
    charcoal: false,
    gold: false,
  });

  // Track cursor. Initial position is seeded from the first pointer move; until
  // then characters rest at their default gaze (mouse at 0,0 → clamped small).
  useEffect(() => {
    setMouse({ x: window.innerWidth / 2, y: window.innerHeight / 3 });

    function onMove(event: MouseEvent) {
      setMouse({ x: event.clientX, y: event.clientY });
    }
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  // Random blink per character.
  useEffect(() => {
    const timers: number[] = [];
    function schedule(type: CharType) {
      const delay = Math.random() * 4000 + 2600;
      const id = window.setTimeout(() => {
        setBlinking((prev) => ({ ...prev, [type]: true }));
        const closeId = window.setTimeout(() => {
          setBlinking((prev) => ({ ...prev, [type]: false }));
          schedule(type);
        }, 150);
        timers.push(closeId);
      }, delay);
      timers.push(id);
    }
    (["orange", "purple", "charcoal", "gold"] as CharType[]).forEach(schedule);
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, []);

  const purpleLean = activeField !== null && !passwordVisible;
  const purpleTilt = activeField === "password" && passwordVisible;
  const groupGlance = purpleTilt;

  return (
    <div
      aria-hidden="true"
      className={`auth-characters${mode === "register" ? " auth-characters--register" : ""}`}
      ref={stageRef}
    >
      {CHARACTERS.map((char) => (
        <MascotCharacter
          key={char.type}
          char={char}
          mouse={mouse}
          blink={blinking[char.type]}
          groupGlance={groupGlance}
          lookAtEachOther={lookAtEachOther}
          purpleLean={purpleLean}
          purpleTilt={purpleTilt}
        />
      ))}
    </div>
  );
}

function MascotCharacter({
  char,
  mouse,
  blink,
  groupGlance,
  lookAtEachOther,
  purpleLean,
  purpleTilt,
}: {
  char: (typeof CHARACTERS)[number];
  mouse: { x: number; y: number };
  blink: boolean;
  groupGlance: boolean;
  lookAtEachOther: boolean;
  purpleLean: boolean;
  purpleTilt: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [center, setCenter] = useState({ x: 0, y: 0 });

  // Measure the character's stage position outside of render. Recomputed on
  // mount, resize and scroll so cursor tracking stays accurate.
  useEffect(() => {
    function measure() {
      const rect = ref.current?.getBoundingClientRect();
      if (rect) setCenter({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 3 });
    }
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, []);

  const centerX = center.x;
  const centerY = center.y;

  const faceX = clamp((mouse.x - centerX) / 20, -15, 15);
  const faceY = clamp((mouse.y - centerY) / 28, -10, 10);
  const bodySkew = clamp(-(mouse.x - centerX) / 120, -6, 6);

  let faceTransform = `translate(${faceX}px, ${faceY}px)`;
  if (groupGlance) {
    faceTransform = GLANCE_FACE[char.type];
  } else if (char.type === "purple" && lookAtEachOther) {
    faceTransform = "translate(10px, 6px)";
  }

  let bodyTransform: string;
  if (char.type === "purple") {
    bodyTransform = purpleTilt
      ? "skewX(-4deg) translateX(18px) translateY(4px)"
      : purpleLean
        ? `skewX(${bodySkew - 10}deg) translateX(34px)`
        : `skewX(${bodySkew}deg)`;
  } else {
    bodyTransform = groupGlance ? "skewX(0deg)" : `skewX(${bodySkew}deg)`;
  }

  function pupilOffset(): [number, number] {
    if (groupGlance) return GLANCE_PUPIL[char.type];
    if (lookAtEachOther && char.type === "purple") return [3, 4];
    return [clamp((mouse.x - centerX) / 50, -5, 5), clamp((mouse.y - centerY) / 60, -5, 5)];
  }
  const [px, py] = pupilOffset();

  const eyeClass = char.eyes === "dot" ? "auth-eye auth-eye--dot" : char.eyes === "compact" ? "auth-eye auth-eye--compact" : "auth-eye";

  return (
    <div
      className={`auth-character ${char.className}`}
      data-auth-blink={blink ? "true" : "false"}
      data-auth-grow={char.type === "purple" && purpleLean ? "true" : "false"}
      ref={ref}
      style={{ transform: bodyTransform }}
    >
      <div className={`auth-character__face ${char.faceClass}`} style={{ transform: faceTransform }}>
        {[0, 1].map((eye) => (
          <span className={eyeClass} key={eye}>
            {char.eyes !== "dot" ? <span className="auth-eye__white" /> : null}
            <span className="auth-eye__pupil" style={{ transform: `translate(${px}px, ${py}px)` }} />
          </span>
        ))}
      </div>
      {char.mouth ? <span className="auth-character__mouth" /> : null}
    </div>
  );
}
