import { hashToInt } from "../random/seed.js";
import type { AgeMode } from "./types.js";

export type BeatTemplate = {
  id: string;
  ageMode: AgeMode;
  externalEmphasis: string;
  internalEmphasis: string;
  mentorBeat: string;
  climaxType: string;
  resolutionPattern: string;
};

const COCON_TEMPLATES: BeatTemplate[] = [
  {
    id: "cocon_soft_path",
    ageMode: "COCON",
    externalEmphasis: "soft obstacle with gentle rhythm",
    internalEmphasis: "small hesitation that melts",
    mentorBeat: "mentor appears in explore",
    climaxType: "calm puzzle",
    resolutionPattern: "quiet return"
  },
  {
    id: "cocon_calm_riddle",
    ageMode: "COCON",
    externalEmphasis: "simple riddle in a safe space",
    internalEmphasis: "need for reassurance",
    mentorBeat: "mentor appears in bond",
    climaxType: "gentle riddle",
    resolutionPattern: "ritual of calm"
  },
  {
    id: "cocon_gentle_bridge",
    ageMode: "COCON",
    externalEmphasis: "small crossing with help",
    internalEmphasis: "finding a steady breath",
    mentorBeat: "mentor appears early",
    climaxType: "cooperation",
    resolutionPattern: "return gift"
  },
  {
    id: "cocon_small_choice",
    ageMode: "COCON",
    externalEmphasis: "one clear choice",
    internalEmphasis: "quiet courage",
    mentorBeat: "mentor appears in explore",
    climaxType: "emotional decision",
    resolutionPattern: "quiet pride"
  },
  {
    id: "cocon_safe_return",
    ageMode: "COCON",
    externalEmphasis: "calm passage",
    internalEmphasis: "letting go of worry",
    mentorBeat: "mentor appears in intro",
    climaxType: "soft cooperation",
    resolutionPattern: "gentle closure"
  }
];

const ACTION_TEMPLATES: BeatTemplate[] = [
  {
    id: "action_rhythm_run",
    ageMode: "ACTION",
    externalEmphasis: "moving obstacle with pace",
    internalEmphasis: "balance speed and focus",
    mentorBeat: "mentor appears in challenge",
    climaxType: "physical puzzle",
    resolutionPattern: "shared rhythm"
  },
  {
    id: "action_team_bridge",
    ageMode: "ACTION",
    externalEmphasis: "team crossing",
    internalEmphasis: "trusting others",
    mentorBeat: "mentor appears in bond",
    climaxType: "cooperation",
    resolutionPattern: "teamwork bridge"
  },
  {
    id: "action_tool_find",
    ageMode: "ACTION",
    externalEmphasis: "tool discovery",
    internalEmphasis: "confidence in ideas",
    mentorBeat: "mentor appears in explore",
    climaxType: "tool use",
    resolutionPattern: "light signal"
  },
  {
    id: "action_map_shift",
    ageMode: "ACTION",
    externalEmphasis: "path that changes",
    internalEmphasis: "staying calm under speed",
    mentorBeat: "mentor appears in explore",
    climaxType: "pattern found",
    resolutionPattern: "brave step"
  },
  {
    id: "action_echo_choice",
    ageMode: "ACTION",
    externalEmphasis: "echoing space",
    internalEmphasis: "listen before act",
    mentorBeat: "mentor appears in bond",
    climaxType: "emotional decision",
    resolutionPattern: "balanced choice"
  }
];

const HEROIQUE_TEMPLATES: BeatTemplate[] = [
  {
    id: "heroique_big_choice",
    ageMode: "HEROIQUE",
    externalEmphasis: "layered obstacle",
    internalEmphasis: "responsibility and resolve",
    mentorBeat: "mentor appears in bond",
    climaxType: "emotional decision",
    resolutionPattern: "promise kept"
  },
  {
    id: "heroique_leadership",
    ageMode: "HEROIQUE",
    externalEmphasis: "group challenge",
    internalEmphasis: "leading with calm",
    mentorBeat: "mentor appears in challenge",
    climaxType: "cooperation",
    resolutionPattern: "caring gesture"
  },
  {
    id: "heroique_puzzle",
    ageMode: "HEROIQUE",
    externalEmphasis: "complex riddle",
    internalEmphasis: "trusting intuition",
    mentorBeat: "mentor appears in explore",
    climaxType: "gentle riddle",
    resolutionPattern: "pattern found"
  },
  {
    id: "heroique_signal",
    ageMode: "HEROIQUE",
    externalEmphasis: "signal across distance",
    internalEmphasis: "patience under pressure",
    mentorBeat: "mentor appears in bond",
    climaxType: "light signal",
    resolutionPattern: "return gift"
  },
  {
    id: "heroique_bridge",
    ageMode: "HEROIQUE",
    externalEmphasis: "wide crossing",
    internalEmphasis: "steady determination",
    mentorBeat: "mentor appears in explore",
    climaxType: "physical puzzle",
    resolutionPattern: "quiet focus"
  }
];

export const BEAT_TEMPLATES: BeatTemplate[] = [
  ...COCON_TEMPLATES,
  ...ACTION_TEMPLATES,
  ...HEROIQUE_TEMPLATES
];

export function pickBeatTemplate(ageMode: AgeMode, seed: string): BeatTemplate {
  const candidates = BEAT_TEMPLATES.filter((tpl) => tpl.ageMode === ageMode);
  if (!candidates.length) {
    return BEAT_TEMPLATES[0];
  }
  const idx = hashToInt(seed) % candidates.length;
  return candidates[idx];
}
