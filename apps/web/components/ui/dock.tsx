"use client";

import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
  type SpringOptions,
} from "framer-motion";
import {
  Children,
  cloneElement,
  createContext,
  useContext,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
} from "react";
import { cn } from "@/lib/utils";

const DEFAULT_MAGNIFICATION = 60;
const DEFAULT_DISTANCE = 130;
const DEFAULT_PANEL_HEIGHT = 46;

type DockContextType = {
  mouseX: MotionValue<number>;
  spring: SpringOptions;
  magnification: number;
  distance: number;
  baseItemSize: number;
};

const DockContext = createContext<DockContextType | undefined>(undefined);

function useDock() {
  const context = useContext(DockContext);
  if (!context) throw new Error("useDock must be used within <Dock>");
  return context;
}

type DockProps = {
  children: React.ReactNode;
  className?: string;
  distance?: number;
  panelHeight?: number;
  magnification?: number;
  spring?: SpringOptions;
};

export function Dock({
  children,
  className,
  spring = { mass: 0.1, stiffness: 150, damping: 12 },
  magnification = DEFAULT_MAGNIFICATION,
  distance = DEFAULT_DISTANCE,
  panelHeight = DEFAULT_PANEL_HEIGHT,
}: DockProps) {
  const mouseX = useMotionValue(Number.POSITIVE_INFINITY);

  return (
    <motion.div
      aria-label="工作台快捷导航"
      className={cn("dock-panel", className)}
      onMouseLeave={() => mouseX.set(Number.POSITIVE_INFINITY)}
      onMouseMove={(event: ReactMouseEvent) => mouseX.set(event.pageX)}
      role="toolbar"
      style={{ height: panelHeight }}
    >
      <DockContext.Provider
        value={{ mouseX, spring, distance, magnification, baseItemSize: panelHeight - 12 }}
      >
        {children}
      </DockContext.Provider>
    </motion.div>
  );
}

type DockItemProps = {
  children: React.ReactNode;
  className?: string;
  active?: boolean;
  ariaLabel?: string;
};

export function DockItem({ children, className, active, ariaLabel }: DockItemProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { distance, magnification, mouseX, spring, baseItemSize } = useDock();

  const mouseDistance = useTransform(mouseX, (value) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return value - bounds.x - bounds.width / 2;
  });

  const sizeTransform = useTransform(
    mouseDistance,
    [-distance, 0, distance],
    [baseItemSize, magnification, baseItemSize],
  );
  const size = useSpring(sizeTransform, spring);

  return (
    <motion.div
      aria-label={ariaLabel}
      className={cn("dock-item group", className)}
      data-active={active}
      ref={ref}
      style={{ width: size, height: size }}
    >
      {Children.map(children, (child) => {
        if (!child || typeof child !== "object" || !("type" in (child as object))) {
          return child;
        }
        const element = child as ReactElement<{ size?: MotionValue<number> }>;
        if (element.type === DockIcon || element.type === DockLabel) {
          return cloneElement(element, { size });
        }
        return element;
      })}
    </motion.div>
  );
}

export function DockIcon({
  children,
  size,
}: {
  children: React.ReactNode;
  size?: MotionValue<number>;
}) {
  const fallback = useMotionValue(22);
  const iconSize = useTransform(size ?? fallback, (value) => Math.max(16, value / 2.1));

  return (
    <motion.div
      className="flex items-center justify-center"
      style={{ width: iconSize, height: iconSize }}
    >
      {children}
    </motion.div>
  );
}

export function DockLabel({ children }: { children: React.ReactNode; size?: MotionValue<number> }) {
  return (
    <span className="dock-label translate-y-1 opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
      {children}
    </span>
  );
}
