import type { CarModel } from '../../state/sampleData';

export type LightGroup =
  'headlights' | 'fog' | 'leftSignal' | 'rightSignal' | 'brake' | 'reverse' | 'rear';

// What the 3D view needs to know about one car's model file. Every file shares the rig the
// animation code drives: a Z-up car (+Y front, +X right) drawn at 0.01 scale, with the nodes
// bonnet_dummy, boot_dummy, door_{lf,lr,rf,rr}_dummy and the axles in SPINNING_WHEEL_NODES.
export interface CarModelSpec {
  file: string;
  // Nodes whose meshes light up for each lamp group. A mesh may only be in one group:
  // each group gives its meshes their own material copy.
  lights: Record<LightGroup, readonly string[]>;
  // Materials the Paint Shop recolours.
  paintMaterials: readonly string[];
  // A node at the charge port, on the car's left side near the back.
  chargePortNode: string;
  // Optional overrides for cars whose lids or rear doors move differently from a saloon.
  frunkOpenAngle?: number;
  trunkOpenAngle?: number;
  // Model X rear doors hinge at the roof spine (door_{lr,rr}_dummy) with an articulated
  // lower joint (door_{lr,rr}_lower) that folds as the wing rises.
  falconWings?: boolean;
  // Cybertruck's powered bed cover: a chain of nested slat nodes under this root.
  tonneauNode?: string;
  // Display name for the rear compartment button when it differs from "Trunk" (e.g. "Tailgate").
  trunkLabel?: string;
  // True when the rear lid must be closed manually by clicking it on the 3D car rather than
  // via an on-screen "Close" button (Cybertruck's tailgate).
  manualTrunkClose?: boolean;
}

export const CAR_MODEL_SPECS: Record<CarModel, CarModelSpec> = {
  // Model 3 3D model (unknown source and licence), rigged as downloaded.
  'model-3': {
    file: 'tesla-model-3.glb',
    lights: {
      // Both headlamps' meshes sit under this one node.
      headlights: ['chrome_Lights_head_l'],
      fog: ['foglights_l', 'foglights_r', 'chrome_foglight_l', 'chrome_foglight_r'],
      leftSignal: ['turn_indicat_l', 'indicator_lights_l', 'light_turn_lr_boot'],
      rightSignal: ['turn_indicat_r', 'indicator_lights_r', 'light_turn_rr_boot'],
      brake: ['light_breake', 'breake_int'],
      reverse: ['lightrevese_boot'],
      rear: ['rear_lights', 'rear_lightsl', 'rear_lightsr', 'back_chrome_light', 'chrome_light'],
    },
    paintMaterials: ['primary', 'primary.001', 'primary.002'],
    chargePortNode: 'rear_lightsl',
  },
  // BloxBloger's 2026 Model Y Performance (CC-BY-NC-4.0). The download is one mesh per
  // material, so its panels were cut apart and hinged to match the Model 3's rig.
  'model-y': {
    file: 'tesla-model-y-2026.glb',
    lights: {
      headlights: ['headlight_l', 'headlight_r', 'light_bar_front'],
      // This car has no fog lamps.
      fog: [],
      leftSignal: ['signal_front_l', 'signal_rear_l'],
      rightSignal: ['signal_front_r', 'signal_rear_r'],
      brake: ['tail_led_l', 'tail_led_r'],
      reverse: ['reverse_l', 'reverse_r'],
      rear: ['light_bar_rear', 'rear_reflector_l', 'rear_reflector_r'],
    },
    paintMaterials: ['paint'],
    chargePortNode: 'signal_rear_l',
  },
  // 2021 Model S Plaid, re-rigged to match the shared Z-up rig.
  'model-s': {
    file: 'tesla-model-s-2021.glb',
    lights: {
      headlights: ['Headlights_Front'],
      fog: ['Foglights_Front'],
      leftSignal: ['Left_Turn_Signal'],
      rightSignal: ['Right_Turn_Signal'],
      brake: ['Brakelight_Trunk'],
      reverse: ['Reverse_Light'],
      rear: ['Headlights_Rear', 'headlights_Trunk'],
    },
    paintMaterials: ['Ultra Red', 'Ultra Red - Fade', 'Ultra Red - Rough'],
    chargePortNode: 'Charge_Cap',
  },
  // 2021 Model X Plaid, re-rigged with articulated falcon-wing rear doors.
  'model-x': {
    file: 'tesla-model-x-2021.glb',
    lights: {
      headlights: ['Headlights_Front'],
      fog: ['Fog_Lights'],
      leftSignal: ['Left_Turn_Signal_Front', 'Left_Turn_Signal_Rear'],
      rightSignal: ['Right_Turn_Signal_Front', 'Right_Turn_Signal_Rear'],
      brake: ['Brake_Lights', 'Brake_Lights_Spoiler'],
      reverse: ['Reverse_Light'],
      rear: ['Headlights_Rear', 'Headlights_Trunk'],
    },
    paintMaterials: ['Deep Blue', 'Deep Blue - Fade', 'Deep Blue - Rough'],
    chargePortNode: 'Charge_Cap',
    falconWings: true,
  },
  // 2024 Cybertruck Foundation Series (geyges on Sketchfab), re-rigged with a drop-down tailgate.
  cybertruck: {
    file: 'tesla-cybertruck-2024.glb',
    lights: {
      headlights: ['Headlights2_105', 'DRL2_13'],
      fog: [],
      leftSignal: ['Left_Turn_Signal_Front2_96'],
      rightSignal: ['Right_Turn_Signal_Front2_95'],
      brake: ['Brake_Lights_Left2_99', 'Brake_Lights_Right2_101', 'Brake_Lights_Trunk2_54'],
      reverse: ['Reverse_Lights2_97'],
      rear: [
        'Headlights_Trunk2_55',
        'Headllights_Rear_Left2_100',
        'Headllights_Rear_Right2_98',
        'Park_Lights2_110',
      ],
    },
    paintMaterials: ['Stainless_Steel'],
    chargePortNode: 'ChargeCap2_47',
    frunkOpenAngle: (48 * Math.PI) / 180,
    // The tailgate hinges along its bottom edge and folds flat outward (+X).
    trunkOpenAngle: (85 * Math.PI) / 180,
    tonneauNode: 'Tonneau_111',
    trunkLabel: 'Tailgate',
    manualTrunkClose: true,
  },
};
