import type { Drill, DrillTag } from '../types';

const DRILL_ID_THUMBNAILS: Record<string, string> = {
  'drill-self-protection': '/drills/court_safety-v1.webp',
  'drill-4398995ea83a80f7bec3da0277289cba': '/drills/low_post_finish-v1.webp',
  'drill-4348995ea83a807aadcfd0c5c6dff170': '/drills/offball_vcut-v1.webp',
  'drill-4338995ea83a80da9f86c95eb772360e': '/drills/interior_pass-v1.webp',
  'drill-4318995ea83a80df9534e864e31f8ea9': '/drills/pnr_def_fight-v1.webp',
  'drill-4318995ea83a80fa91f1c82c0297e92f': '/drills/dribble_handoff-v1.webp',
  'drill-4318995ea83a809ca179fc145694c7c6': '/drills/spin_layup-v1.webp',
  'drill-42e8995ea83a806d92f3fe0b8e35eccc': '/drills/shooting_flow-v1.webp',
  'drill-42e8995ea83a8051ac53efe43d4520c7': '/drills/fast_break-v1.webp',
  'drill-4298995ea83a800fa8b6d0a9557d0625': '/drills/ankle_rehab-v1.webp',
  'drill-4228995ea83a80ea8b97dcd392fa24e2': '/drills/footwork_stepback-v1.webp',
  'drill-3e98995ea83a801391ecf5b904790f56': '/drills/high_catch-v1.webp',
  'drill-3e98995ea83a80b698d5d66f09dbc05c': '/drills/defense_stance-v1.webp',
  'drill-3e98995ea83a80d19de4cd6861e617b6': '/drills/mindset_notes-v1.webp',
  'drill-3e68995ea83a806397afdba992516bce': '/drills/crossover_drive-v1.webp',
  'drill-3e18995ea83a801a9e4ffe46c6081f26': '/drills/pnr_offense-v1.webp',
  'drill-3e18995ea83a80629416e8862e0f55ab': '/drills/pnr_def_switch-v1.webp',
  'drill-3778995ea83a807299a4ebc64f49cb1c': '/drills/pump_fake-v1.webp',
  'drill-3318995ea83a80b3831bed5d95327781': '/drills/rebound_boxout-v1.webp',
  'drill-31f8995ea83a801c9a60cf2719e2603f': '/drills/sky_hook-v1.webp',
  'drill-3068995ea83a80428244d8729e07bc42': '/drills/contact_dribble-v1.webp',
  'drill-3018995ea83a8040acbef9872cc5384d': '/drills/triple_threat-v1.webp',
  'drill-2fe8995ea83a80619962c045411d9bb3': '/drills/pullup_jumper-v1.webp',
  'drill-2fc8995ea83a8004bcb1f24ec8de87e1': '/drills/ball_handling-v1.webp',
  'drill-2df8995ea83a800e8745e3a44e306898': '/drills/pocket_dribble-v1.webp',
  'drill-2df8995ea83a8096a6ebd4652dcfc5b1': '/drills/shooting_form-v1.webp',
  'drill-2dd8995ea83a80da8debc068fa3a13b0': '/drills/post_seal_spin-v1.webp',
  'drill-2d98995ea83a8033a994e9833a55bd64': '/drills/shoulder_prehab-v1.webp',
  'drill-2d58995ea83a80b28123f4bb68b8e4eb': '/drills/contact_layup-v1.webp',
  'drill-2d48995ea83a8080811cf8dbf33e6ee5': '/drills/dip_catch_shoot-v1.webp',
};

const TAG_FALLBACK_THUMBNAILS: Record<DrillTag, string> = {
  shooting: '/drills/shooting_form-v1.webp',
  篮下: '/drills/low_post_finish-v1.webp',
  运球: '/drills/pocket_dribble-v1.webp',
  球性: '/drills/ball_handling-v1.webp',
  接球: '/drills/high_catch-v1.webp',
  防守: '/drills/defense_stance-v1.webp',
  配合: '/drills/offball_vcut-v1.webp',
  recovery: '/drills/shoulder_prehab-v1.webp',
};

/**
 * Returns the visual thumbnail for any drill so users can scan & locate drills at a glance:
 * 1. User-uploaded custom image (drill.images[0]) takes priority if present.
 * 2. Bespoke static illustration mapped by drill.id.
 * 3. Smart fallback by first tag so newly created drills also always have a crisp visual.
 */
export function getDrillThumbnail(drill: Drill): string {
  if (drill.images && drill.images.length > 0 && drill.images[0].dataUrl) {
    return drill.images[0].dataUrl;
  }
  if (DRILL_ID_THUMBNAILS[drill.id]) {
    return DRILL_ID_THUMBNAILS[drill.id];
  }
  const firstTag = drill.tags?.[0];
  if (firstTag && TAG_FALLBACK_THUMBNAILS[firstTag]) {
    return TAG_FALLBACK_THUMBNAILS[firstTag];
  }
  return '/drills/shooting_form-v1.webp';
}
