import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentRef,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Stage, useEnvironment, useGLTF, OrbitControls } from '@react-three/drei';
import { AdditiveBlending, Box3, Raycaster, Vector3 } from 'three';
import type * as THREE from 'three';
import { getCarModelPath } from '../../utils/assetPaths';
import { paintFinish, type CarModel, type PaintColor } from '../../state/sampleData';
import { CAR_MODEL_SPECS, type CarModelSpec, type LightGroup } from './carModels';
import type { CarLightState } from './vehicleLights';
import { NO_ANCHORS, setCompartmentAnchors, type ScreenPoint } from './compartmentAnchors';
import { applyTonneau, collectTonneauSlats, type TonneauSlat } from './tonneau';
import {
  AZIMUTH_RETURN_DELAY_MS,
  AZIMUTH_SMOOTH_TIME,
  CLOSED_DOORS,
  DEFAULT_AZIMUTH,
  DOOR_IDS,
  DOOR_OPEN_ANGLE,
  FALCON_WING_LOWER_ANGLE,
  FALCON_WING_TOP_ANGLE,
  createParts,
  doorNodeName,
  falconWingLowerNodeName,
  findDoorId,
  getPartTargets,
  isClick,
  isTrunkNode,
  MAX_ELEVATION,
  MIN_ELEVATION,
  nearestAngle,
  PANEL_ELEVATION,
  stepDamped,
  stepParts,
  type CarParts,
  type Damped,
  type DoorId,
  type DoorStates,
  type VehiclePose,
  SPINNING_WHEEL_NODES,
} from './vehiclePose';
import styles from './VehicleModel.module.css';

export type { DoorId, DoorStates, VehiclePose };

interface VehicleModelProps {
  pose: VehiclePose;
  // Cybertruck's powered bed cover opens independently of the frunk and tailgate.
  tonneauOpen?: boolean;
  // Controls the doors. Leave it out and the model keeps its own door state.
  doors?: DoorStates;
  onDoorToggle?: (door: DoorId) => void;
  // Called when the user clicks an open manual-close tailgate on the 3D car to close it.
  onTrunkClose?: () => void;
  // Called once the model has loaded, which is what the loading screen waits for.
  onReady?: () => void;
  // Lamps and paint follow the store, so the 3D car shows what the screen says.
  lights?: CarLightState;
  paint?: PaintColor;
  speed?: number;
  // Which car to show. Switching remounts the model, so its rig and labels start afresh.
  model?: CarModel;
  // How much room the camera leaves around the car; below 1 the car fills more of the view.
  // A number, or one worked out from the canvas's width over its height, since the fit
  // itself only looks at the height.
  fitMargin?: number | ((aspect: number) => number);
  // How high the camera rests above the ground, in radians; see vehiclePose.
  elevation?: number;
  // Where around the car the camera rests, in radians; see vehiclePose.
  azimuth?: number;
}

interface ModelProps extends VehicleModelProps {
  model: CarModel;
  scale?: number;
  pressRef: RefObject<PointerPress>;
}

interface PointerPress {
  x: number;
  y: number;
  // The furthest the pointer has got from where it went down, in pixels. Measuring only
  // the two ends would read a drag that came back to its start as a click.
  travel: number;
}

interface CarNodes {
  car: THREE.Object3D;
  frunk: THREE.Object3D | undefined;
  trunk: THREE.Object3D | undefined;
  tonneauRoot: THREE.Object3D | undefined;
  tonneauSlats: TonneauSlat[];
  doors: Partial<Record<DoorId, THREE.Object3D>>;
  lowerDoors: Partial<Record<'lr' | 'rr', THREE.Object3D>>;
}

type OrbitControlsHandle = ComponentRef<typeof OrbitControls>;

// Stage's Bounds refits the camera distance, but keeps this direction.
const cameraPosition = (elevation: number, azimuth: number): [number, number, number] => [
  5 * Math.cos(elevation) * Math.sin(azimuth),
  5 * Math.sin(elevation),
  5 * Math.cos(elevation) * Math.cos(azimuth),
];

const CAMERA_FOV = 22;

// How high above its part each label hangs, in car heights, as the car's own screen does:
// the frunk's label low beside the bonnet, the trunk's higher up at the back, and the lock
// above the roof with its line stopping just short of it.
const FRUNK_LIFT = 0.38;
// The trunk's point is low on the tail, so its label goes higher to clear the roofline.
const TRUNK_LIFT = 0.8;
// On Cybertruck the tonneau label sits high above the bed and the tailgate label sits lower
// behind it so the two rear labels stay vertically staggered and never overlap.
const TONNEAU_LIFT = 0.95;
const TAILGATE_LIFT = 0.28;
const LOCK_LIFT = 0.36;
const LOCK_LINE_GAP = 0.1;

const ORBIT_TARGET: [number, number, number] = [0, -0.5, 0];
// OrbitControls measures from straight overhead, so the highest camera is the smallest angle.
const polarAngle = (elevation: number) => Math.PI / 2 - elevation;

const carModelPath = (model: CarModel) => getCarModelPath(CAR_MODEL_SPECS[model].file);

// Poly Haven's Empty Warehouse 01 (CC0), halved from the 1k file. It only lights the car,
// so the extra resolution bought nothing. Stage's presets download from a third-party CDN.
const stageEnvironment = {
  files: `${import.meta.env.BASE_URL}environments/empty_warehouse_01_512.hdr`,
};

// Start downloading this while the loading screen is up, not when the canvas mounts. The
// default car's file is already on its way: index.html preloads it.
useEnvironment.preload(stageEnvironment);

function applyParts(nodes: CarNodes, parts: CarParts, spec: CarModelSpec) {
  nodes.car.rotation.y = parts.rotation.value;
  if (nodes.frunk) nodes.frunk.rotation.x = parts.frunk.value;
  if (nodes.trunk) nodes.trunk.rotation.x = parts.trunk.value;
  applyTonneau(nodes.tonneauSlats, parts.tonneau.value);
  for (const id of DOOR_IDS) {
    const door = nodes.doors[id];
    if (!door) continue;
    if (spec.falconWings && (id === 'lr' || id === 'rr')) {
      // Left doors animate to -DOOR_OPEN_ANGLE and right doors to +DOOR_OPEN_ANGLE;
      // flip the sign so +Y lifts the left wing upward and -Y lifts the right wing.
      const ratio = -parts[id].value / DOOR_OPEN_ANGLE;
      door.rotation.y = ratio * FALCON_WING_TOP_ANGLE;
      const lower = nodes.lowerDoors[id];
      if (lower) lower.rotation.y = -ratio * FALCON_WING_LOWER_ANGLE;
    } else {
      door.rotation.z = parts[id].value;
    }
  }
}

type EmissiveMaterial = THREE.MeshStandardMaterial & {
  emissive: THREE.Color;
  emissiveIntensity: number;
};

// Pure-emissive lamp overlays (black base colour with an emissive map) sit just over the
// lamp housings and are authored for additive blending, so unlit areas stay invisible.
const prepareLampMaterial = (material: THREE.Material) => {
  const cloned = material.clone();
  const standard = cloned as THREE.MeshStandardMaterial;
  if (standard.emissiveMap && standard.color && standard.color.getHex() === 0) {
    standard.blending = AdditiveBlending;
    standard.transparent = true;
    standard.depthWrite = false;
  }
  return cloned;
};

// The model files reuse a few light materials across unrelated lamps, so each group gets its
// own copy. Without that, a left indicator would also light the right one.
const collectMeshes = (root: THREE.Object3D, names: readonly string[]): THREE.Mesh[] => {
  const meshes: THREE.Mesh[] = [];
  names.forEach((name) => {
    root.getObjectByName(name)?.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Give every lamp its own material instance.
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(prepareLampMaterial)
        : prepareLampMaterial(mesh.material);
      meshes.push(mesh);
    });
  });
  return meshes;
};

const setEmissive = (meshes: THREE.Mesh[], color: string, intensity: number) => {
  meshes.forEach((mesh) => {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach((material) => {
      const lit = material as EmissiveMaterial;
      if (!lit.emissive) return;
      lit.emissive.set(color);
      lit.emissiveIntensity = intensity;
      lit.needsUpdate = true;
    });
  });
};

const collectPaintMaterials = (
  root: THREE.Object3D,
  names: readonly string[],
): EmissiveMaterial[] => {
  const materials: EmissiveMaterial[] = [];
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    list.forEach((material) => {
      const paint = material as EmissiveMaterial;
      if (names.includes(material.name) && !materials.includes(paint)) materials.push(paint);
    });
  });
  return materials;
};

function Model({
  model,
  pose,
  tonneauOpen = false,
  doors,
  onDoorToggle,
  onTrunkClose,
  onReady,
  pressRef,
  lights,
  paint,
  speed = 0,
  ...props
}: ModelProps) {
  const spec = CAR_MODEL_SPECS[model];
  const { scene } = useGLTF(carModelPath(model));
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    onReady?.();
  }, [onReady]);

  const frameloop = useThree((state) => state.frameloop);
  const [localDoors, setLocalDoors] = useState(CLOSED_DOORS);
  const doorStates = doors ?? localDoors;
  const partsRef = useRef<CarParts | null>(null);
  const nodes = useMemo<CarNodes>(() => {
    const tonneauRoot = spec.tonneauNode ? scene.getObjectByName(spec.tonneauNode) : undefined;
    return {
      car: scene,
      frunk: scene.getObjectByName('bonnet_dummy'),
      trunk: scene.getObjectByName('boot_dummy'),
      tonneauRoot,
      tonneauSlats: collectTonneauSlats(tonneauRoot),
      doors: Object.fromEntries(
        DOOR_IDS.map((id) => [id, scene.getObjectByName(doorNodeName(id))]),
      ),
      lowerDoors: {
        lr: scene.getObjectByName(falconWingLowerNodeName('lr')),
        rr: scene.getObjectByName(falconWingLowerNodeName('rr')),
      },
    };
  }, [scene, spec.tonneauNode]);

  const lightGroups = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(spec.lights).map(([key, names]) => [key, collectMeshes(scene, names)]),
      ) as Record<LightGroup, THREE.Mesh[]>,
    [scene, spec],
  );
  const paintMaterials = useMemo(
    () => collectPaintMaterials(scene, spec.paintMaterials),
    [scene, spec],
  );
  // Each axle spins about its own centre. In the Model 3 their shared parent, wheel_rf_dummy,
  // sits on the front axle with the rear axle as a child, so spinning it swings the rear wheels around
  // the front ones and they come off the car.
  const wheels = useMemo(
    () =>
      SPINNING_WHEEL_NODES.map((name) => scene.getObjectByName(name)).filter(
        (wheel): wheel is THREE.Object3D => Boolean(wheel),
      ),
    [scene],
  );
  const wheelAngle = useRef(0);
  // Where the frunk and trunk leader lines end, in the car's own space: the middle of each lid.
  // The charge port is in the left tail light; the second point is a step outward from it,
  // to tell when that side of the car faces away.
  const anchorsRef = useRef<{
    frunk: Vector3 | null;
    trunk: Vector3 | null;
    tonneau: Vector3 | null;
    centre: Vector3;
    roof: Vector3;
    port: [Vector3, Vector3] | null;
    // The car's height in the scene, which sets how far above it the labels hang.
    height: number;
  } | null>(null);

  // The canvas only draws on request, so a change has to ask for the first frame. Coming
  // back to the tab asks too, in case an animation was cut off when the tab was hidden.
  useEffect(() => {
    invalidate();
  }, [invalidate, pose, doorStates, tonneauOpen, frameloop]);

  useEffect(() => {
    if (!lights) return;
    setEmissive(
      lightGroups.headlights,
      '#ffffff',
      lights.headlights ? (lights.highBeams ? 2.4 : 1.4) : 0,
    );
    setEmissive(lightGroups.fog, '#ffd27a', lights.fog ? 1.1 : 0);
    setEmissive(lightGroups.leftSignal, '#ffb300', lights.leftSignal ? 1.8 : 0);
    setEmissive(lightGroups.rightSignal, '#ffb300', lights.rightSignal ? 1.8 : 0);
    setEmissive(lightGroups.brake, '#ff2b2b', lights.brake ? 1.8 : 0.25);
    setEmissive(lightGroups.reverse, '#ffffff', lights.reverse ? 1.4 : 0);
    setEmissive(lightGroups.rear, '#ff2b2b', lights.brake ? 1.5 : lights.headlights ? 0.5 : 0.2);
    invalidate();
  }, [
    invalidate,
    lightGroups,
    lights?.headlights,
    lights?.highBeams,
    lights?.fog,
    lights?.leftSignal,
    lights?.rightSignal,
    lights?.brake,
    lights?.reverse,
  ]);

  useEffect(() => {
    if (!paint) return;
    const { body, metalness, roughness } = paintFinish(paint);
    paintMaterials.forEach((material) => {
      material.color.set(body);
      material.metalness = metalness;
      material.roughness = roughness;
      material.needsUpdate = true;
    });
    invalidate();
  }, [invalidate, paint, paintMaterials]);

  // Each frame the lids are projected onto the screen, so the labels' lines follow the car
  // as it turns or the camera orbits.
  const publishAnchors = (state: { camera: THREE.Camera; gl: THREE.WebGLRenderer }) => {
    if (!anchorsRef.current) {
      scene.updateWorldMatrix(true, true);
      const carBox = new Box3().setFromObject(scene);
      const carCentre = carBox.getCenter(new Vector3());
      // Drops a point straight down onto the car's top surface, so a line from above ends on
      // the outline you can see rather than somewhere inside the body.
      const raycaster = new Raycaster();
      const onSurface = (point: Vector3) => {
        raycaster.set(new Vector3(point.x, carBox.max.y + 1, point.z), new Vector3(0, -1, 0));
        const hit = raycaster
          .intersectObject(scene, true)
          .find(({ object }) => (object as THREE.Mesh).isMesh && object.visible);
        if (hit) point.y = hit.point.y;
        return point;
      };
      // The middle of the lid, moved a quarter of its length out towards its end of the car,
      // then down onto its surface: the trunk lid's box takes in the rear glass, so its
      // plain middle sits on the roof, and halfway up the box is inside the car.
      const lidTop = (node: THREE.Object3D | undefined) => {
        if (!node) return null;
        const box = new Box3().setFromObject(node);
        if (box.isEmpty()) return null;
        const centre = box.getCenter(new Vector3());
        const size = box.getSize(new Vector3());
        const outward = new Vector3(centre.x - carCentre.x, 0, centre.z - carCentre.z);
        if (outward.lengthSq() > 0) {
          outward.normalize();
          const halfLength = (Math.abs(outward.x) * size.x + Math.abs(outward.z) * size.z) / 2;
          centre.addScaledVector(outward, halfLength / 2);
        }
        return scene.worldToLocal(onSurface(centre));
      };
      const portNode = scene.getObjectByName(spec.chargePortNode);
      const portBox = portNode ? new Box3().setFromObject(portNode) : null;
      let port: [Vector3, Vector3] | null = null;
      if (portBox && !portBox.isEmpty()) {
        const point = portBox.getCenter(new Vector3());
        // Straight out of the car's side: the car is lengthwise along whichever axis is longer.
        const carSize = new Box3().setFromObject(scene).getSize(new Vector3());
        const outward = new Vector3(point.x - carCentre.x, 0, point.z - carCentre.z);
        if (carSize.x > carSize.z) outward.x = 0;
        else outward.z = 0;
        outward.normalize();
        const step = point.clone().addScaledVector(outward, 0.3);
        port = [scene.worldToLocal(point), scene.worldToLocal(step)];
      }
      let tonneau: Vector3 | null = null;
      if (nodes.tonneauRoot && nodes.tonneauSlats.length > 0) {
        // Anchor roughly a third of the way back along the bed cover, matching the car's screen
        // and keeping clear of both the roof lock and the rear tailgate label.
        const anchorSlat = nodes.tonneauSlats[Math.floor(nodes.tonneauSlats.length * 0.3)];
        const worldPoint = nodes.tonneauRoot.localToWorld(
          new Vector3(anchorSlat.x, anchorSlat.y, 0),
        );
        tonneau = scene.worldToLocal(worldPoint);
      }
      anchorsRef.current = {
        frunk: lidTop(nodes.frunk),
        trunk: lidTop(nodes.trunk),
        tonneau,
        centre: scene.worldToLocal(carCentre.clone()),
        roof: scene.worldToLocal(
          new Vector3(carCentre.x, new Box3().setFromObject(scene).max.y, carCentre.z),
        ),
        port,
        height: new Box3().setFromObject(scene).getSize(new Vector3()).y,
      };
    }
    const rect = state.gl.domElement.getBoundingClientRect();
    // A lift raises the point straight up, in car heights, whichever way the car faces.
    const toScreen = (local: Vector3 | null, lift = 0): ScreenPoint | null => {
      if (!local || rect.width === 0) return null;
      const point = scene.localToWorld(local.clone());
      point.y += lift * anchorsRef.current!.height;
      point.project(state.camera);
      return {
        x: rect.left + ((point.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - point.y) / 2) * rect.height,
      };
    };
    const { port, centre } = anchorsRef.current;
    let chargePort = null;
    if (port) {
      const at = scene.localToWorld(port[0].clone());
      const normal = scene.localToWorld(port[1].clone()).sub(at);
      const facing = normal.dot(state.camera.position.clone().sub(at)) > 0;
      const point = facing ? toScreen(port[0]) : null;
      const middle = toScreen(centre);
      if (point && middle) chargePort = { ...point, side: point.x >= middle.x ? 1 : -1 } as const;
    }
    const { frunk, trunk, tonneau, roof } = anchorsRef.current;
    setCompartmentAnchors({
      frunk: toScreen(frunk),
      trunk: toScreen(trunk),
      tonneau: toScreen(tonneau),
      chargePort,
      roof: toScreen(roof),
      frunkLabel: toScreen(frunk, FRUNK_LIFT),
      trunkLabel: toScreen(trunk, spec.tonneauNode ? TAILGATE_LIFT : TRUNK_LIFT),
      tonneauLabel: toScreen(tonneau, TONNEAU_LIFT),
      lockIcon: toScreen(roof, LOCK_LIFT),
      roofLine: toScreen(roof, LOCK_LINE_GAP),
    });
  };

  useFrame((state, delta) => {
    const targets = getPartTargets(
      pose,
      doorStates,
      {
        frunk: spec.frunkOpenAngle,
        trunk: spec.trunkOpenAngle,
      },
      tonneauOpen,
    );
    // The first frame places the car in its pose. Later changes animate.
    partsRef.current ??= createParts(targets);
    const isMoving = stepParts(partsRef.current, targets, delta);
    applyParts(nodes, partsRef.current, spec);
    publishAnchors(state);
    if (speed > 0) {
      wheelAngle.current += speed * delta * 0.08;
      wheels.forEach((wheel) => {
        wheel.rotation.x = wheelAngle.current;
      });
      state.invalidate();
    } else if (isMoving) {
      state.invalidate();
    }
  });

  useEffect(
    () => () => {
      applyTonneau(nodes.tonneauSlats, 0);
      setCompartmentAnchors(NO_ANCHORS);
    },
    [nodes.tonneauSlats],
  );

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (!isClick(pressRef.current.travel)) return;
    if (spec.manualTrunkClose && pose === 'trunk' && isTrunkNode(event.object)) {
      onTrunkClose?.();
      return;
    }
    const door = findDoorId(event.object);
    if (!door) return;
    if (!doors) setLocalDoors((current) => ({ ...current, [door]: !current[door] }));
    onDoorToggle?.(door);
  };

  return (
    <group onClick={handleClick}>
      <primitive object={scene} {...props} />
    </group>
  );
}

function ControlledOrbitControls({ elevation, azimuth }: { elevation: number; azimuth: number }) {
  const controlsRef = useRef<OrbitControlsHandle>(null);
  const azimuthRef = useRef<Damped | null>(null);
  const polarRef = useRef<Damped | null>(null);
  const draggingRef = useRef(false);
  const returnTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const invalidate = useThree((state) => state.invalidate);
  const restingPolar = polarAngle(elevation);
  const restingPolarRef = useRef(restingPolar);
  const restingAzimuthRef = useRef(azimuth);

  useEffect(() => () => clearTimeout(returnTimer.current), []);

  const easeToRest = useCallback(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    azimuthRef.current = {
      value: nearestAngle(controls.getAzimuthalAngle(), restingAzimuthRef.current),
      velocity: 0,
    };
    polarRef.current = { value: controls.getPolarAngle(), velocity: 0 };
    invalidate();
  }, [invalidate]);

  // A new resting view, such as opening Park View, glides there rather than jumping. A
  // drag in progress keeps the camera where the finger has it until it lets go.
  useEffect(() => {
    restingPolarRef.current = restingPolar;
    restingAzimuthRef.current = azimuth;
    if (!draggingRef.current) easeToRest();
  }, [restingPolar, azimuth, easeToRest]);

  const handleStart = () => {
    clearTimeout(returnTimer.current);
    draggingRef.current = true;
    azimuthRef.current = null;
    polarRef.current = null;
  };

  // The car stays where it was spun to, and only eases back once it has been left alone.
  const handleEnd = () => {
    draggingRef.current = false;
    clearTimeout(returnTimer.current);
    returnTimer.current = setTimeout(easeToRest, AZIMUTH_RETURN_DELAY_MS);
  };

  useFrame((state, delta) => {
    const controls = controlsRef.current;
    const spin = azimuthRef.current;
    const polar = polarRef.current;
    if (!controls || (!spin && !polar)) return;
    let isMoving = false;
    if (spin) {
      if (stepDamped(spin, restingAzimuthRef.current, AZIMUTH_SMOOTH_TIME, delta)) isMoving = true;
      else azimuthRef.current = null;
      controls.setAzimuthalAngle(spin.value);
    }
    if (polar) {
      if (stepDamped(polar, restingPolarRef.current, AZIMUTH_SMOOTH_TIME, delta)) isMoving = true;
      else polarRef.current = null;
      controls.setPolarAngle(polar.value);
    }
    if (isMoving) state.invalidate();
  });

  // With damping on, setAzimuthalAngle moves 5% of the way and carries the rest into later
  // updates, which would fight the ease back to the default angle.
  return (
    <OrbitControls
      ref={controlsRef}
      target={ORBIT_TARGET}
      enableDamping={false}
      enableZoom={false}
      enablePan={false}
      enableRotate={true}
      minPolarAngle={Math.min(polarAngle(MAX_ELEVATION), restingPolar)}
      maxPolarAngle={Math.max(polarAngle(MIN_ELEVATION), restingPolar)}
      onStart={handleStart}
      onEnd={handleEnd}
    />
  );
}

function FittedStage({
  fitMargin,
  children,
}: {
  fitMargin: NonNullable<VehicleModelProps['fitMargin']>;
  children: ReactNode;
}) {
  const aspect = useThree((state) => state.size.width / Math.max(1, state.size.height));
  const margin = typeof fitMargin === 'function' ? fitMargin(aspect) : fitMargin;
  return (
    <Stage environment={stageEnvironment} adjustCamera={margin}>
      {children}
    </Stage>
  );
}

function subscribeToTabVisibility(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

const isTabHidden = () => document.hidden;

export function VehicleModel({
  pose,
  tonneauOpen = false,
  doors,
  onDoorToggle,
  onTrunkClose,
  onReady,
  lights,
  paint,
  speed = 0,
  model = 'model-3',
  fitMargin = 1,
  elevation = PANEL_ELEVATION,
  azimuth = DEFAULT_AZIMUTH,
}: VehicleModelProps) {
  const tabHidden = useSyncExternalStore(subscribeToTabVisibility, isTabHidden);
  // The canvas only reads its camera once; later heights are eased to by the controls.
  const [initialPosition] = useState(() => cameraPosition(elevation, azimuth));
  const pressRef = useRef<PointerPress>({ x: 0, y: 0, travel: 0 });

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    pressRef.current = { x: event.clientX, y: event.clientY, travel: 0 };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    const distance = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    press.travel = Math.max(press.travel, distance);
  };

  return (
    <Canvas
      frameloop={tabHidden ? 'never' : 'demand'}
      dpr={[1, 2]}
      camera={{
        // A long lens from further back, as on the car: a wide one up close makes the nose
        // loom and the far wheel shrink. Stage's fit backs the camera off to suit.
        fov: CAMERA_FOV,
        position: initialPosition,
        near: 0.1,
        far: 1000,
      }}
      style={{ position: 'relative' }}
      className={styles.carModelWrapper}
      // A touch near the panel edge is the separator's: the panel library claims it before
      // it gets here, and the car mustn't spin while the panel is dragged.
      onPointerDownCapture={(event) => {
        if (event.defaultPrevented) event.stopPropagation();
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
    >
      <FittedStage key={model} fitMargin={fitMargin}>
        <Model
          key={model}
          model={model}
          scale={0.01}
          pose={pose}
          tonneauOpen={tonneauOpen}
          doors={doors}
          onDoorToggle={onDoorToggle}
          onTrunkClose={onTrunkClose}
          onReady={onReady}
          pressRef={pressRef}
          lights={lights}
          paint={paint}
          speed={speed}
        />
      </FittedStage>
      <ControlledOrbitControls elevation={elevation} azimuth={azimuth} />
    </Canvas>
  );
}
