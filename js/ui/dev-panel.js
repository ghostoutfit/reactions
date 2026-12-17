// ─── Dev panel — type "dev" anywhere to open ─────────────────────────────────
// Composition is here rather than in the toolbar because the toolbar's layout is
// tight; promote it whenever these stop being experiment knobs.
(function devPanel() {
  const panel = document.createElement('div');
  panel.id = 'devPanel';
  panel.style.cssText = 'position:fixed;right:14px;bottom:178px;z-index:9000;display:none;' +
    'background:rgba(8,6,24,0.96);border:1px solid rgba(255,45,120,0.35);border-radius:10px;' +
    'padding:10px 12px;font-family:Lexend,sans-serif;font-size:11px;color:rgba(255,255,255,0.8);' +
    // The panel is taller than most screens now (1131 px, anchored 178 px up, so
    // it wants a 1309 px viewport). Scroll it in place rather than let controls
    // run off the top where they cannot be reached.
    'width:220px;box-shadow:0 6px 30px rgba(0,0,0,0.7);' +
    'max-height:calc(100vh - 196px);overflow-y:auto;overscroll-behavior:contain;';

  const row = (id, label, min, max, step, value, colour) =>
    '<label style="display:flex;justify-content:space-between;margin:9px 0 3px;">' +
      '<span>' + label + '</span>' +
      '<span id="' + id + 'Val" style="color:' + colour + ';font-weight:700">' + value + '</span>' +
    '</label>' +
    '<input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + step +
      '" value="' + value + '" style="width:100%">';

  panel.innerHTML =
    '<div style="font-size:9px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.5;">Dev</div>' +
    // ── TUNING NOW ────────────────────────────────────────
    // ABOVE ACTIVE, because these are the three being turned THIS SESSION and
    // the two sliders are judged against the checkbox: with the full curve on
    // at every temperature the shape can be dialled in without heating the
    // world first. Each lives here and nowhere else — the Line graph group
    // below no longer carries them.
    '<div style="font-size:9px;letter-spacing:0.08em;text-transform:uppercase;' +
      'color:#00e5ff;font-weight:700;margin-top:10px;">Tuning now</div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devFullCurve" style="margin:0">' +
      '<span>Full graph at all temps</span>' +
    '</label>' +
    row('devCurveGain', 'Curve exaggeration', 1, 5, 0.05, reactionCurveGain(), '#00e5ff') +
    row('devGFStart', 'Fields line starts', -0.5, 0.5, 0.01, reactionFieldsStart(), '#00e5ff') +
    row('devGFDelta', 'Fields start → end', -1, 1, 0.01, reactionFieldsDrop(), '#00e5ff') +
    row('devGMStart', 'Motion line starts', -0.5, 0.5, 0.01, reactionMotionStart(), '#ff3a6e') +
    // ── ACTIVE ────────────────────────────────────────────
    // THE WORKING SET, not a favourites list. The panel is over a thousand
    // pixels tall and most of it is tuning that was settled once and should
    // stay settled; these are the few still being turned, and burying them
    // among fifty that are not is what made the panel tiring to use.
    //
    // Each of these lives HERE AND NOWHERE ELSE. A slider duplicated into two
    // groups is two controls on one variable that drift out of step the moment
    // one of them moves, and the stale one is then a lie about the state of
    // the sim — the same reason `syncCompositionSliders` exists.
    '<div style="font-size:9px;letter-spacing:0.08em;text-transform:uppercase;' +
      'color:#ffd84d;font-weight:700;margin-top:10px;">Active</div>' +
    '<div style="opacity:0.45;font-size:10px;margin-bottom:2px;">still being ' +
      'turned. Below the line is settled tuning.</div>' +
    // FIRST IN ACTIVE because it is the one switch that changes what the whole
    // sim is modelling — whether a hit's energy stacks in the bond or has to
    // carry it in one go — so everything below is read against where this sits.
    '<label style="display:flex;justify-content:space-between;align-items:center;margin:9px 0 3px;">' +
      '<span>Bond storage</span>' +
      '<select id="devVibMode" style="background:#141822;color:#cfe3ff;border:1px solid #2a3344;' +
        'border-radius:4px;font:inherit;font-size:11px;padding:1px 3px;max-width:118px;">' +
        Object.keys(VIB_MODES).map(k =>
          '<option value="' + k + '"' + (k === vibMode ? ' selected' : '') + '>' +
          VIB_MODES[k] + '</option>').join('') +
      '</select>' +
    '</label>' +
    '<div id="devVibModeNote" style="opacity:0.45;font-size:10px;"></div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devFollow" style="margin:0">' +
      '<span>Follow one atom</span>' +
    '</label>' +
    '<div style="opacity:0.45;font-size:10px;margin-left:21px;">click an atom; ' +
      'the line graph becomes its graph. Click empty space to drop it</div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devReplay" style="margin:0">' +
      '<span>Replay the moment</span>' +
    '</label>' +
    '<div style="opacity:0.45;font-size:10px;margin-left:21px;">when the followed ' +
      'atom joins or breaks, that moment runs again slowly and close up. REPLAY ' +
      'AGAIN repeats it; press it mid-replay to loop</div>' +
    row('devReplayRate', 'Replay speed',    0.05, 1,   0.05, replayRate,     '#ffd84d') +
    row('devReplayZoom', 'Replay zoom',     1,    5,   0.1,  replayZoom,     '#ffd84d') +
    row('devReplayBanner', 'REPLAY text size', 40, 240, 4, replayBannerPx, '#ffd84d') +
    row('devReplayBlink', 'REPLAY blink',   0.5,  5,   0.1,  replayBlinkSec, '#ffd84d') +
    row('devReplayHold', 'Replay cooldown', 0,    15,  0.5,  replayCooldown, '#ffd84d') +
    row('devReplayDetail', 'Replay detail', 1,  6,   0.1,  replayDetail,   '#ffd84d') +
    row('devActivation', 'Curve appears at', 0.3, 3, 0.05, activationGuess, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">how hot it has to be before the ' +
      'graph shows a reaction instead of a flat line. x the break threshold the ' +
      'hardest hit has to reach. Once anything actually breaks the graph stops ' +
      'guessing</div>' +
    '<div style="opacity:0.45;font-size:10px;">how long it runs normally before ' +
      'another moment may interrupt. The button ignores it</div>' +
    row('devFollowGlow', 'Followed: glow',     0, 2,    0.05, followGlow,   '#ffd84d') +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devToroid" style="margin:0">' +
      '<span>Asteroids box (no walls)</span>' +
    '</label>' +
    '<div style="opacity:0.45;font-size:10px;margin-left:21px;">off the right ' +
      'edge and on at the left. Collisions take the shortest way round and a ' +
      'molecule on a seam is drawn on both sides. With no walls to flip it, net ' +
      'momentum is conserved \u2014 DRIFT DAMPING is what stops the whole gas ' +
      'sliding</div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devMotionSpan" style="margin:0">' +
      '<span>Motion line spans speeds</span>' +
    '</label>' +
    '<div style="opacity:0.45;font-size:10px;margin-left:21px;">off (shipped): ' +
      'motion shares fields\u2019 scale, so the dip is exactly as big as the ' +
      'hump and the two always add to the same total on screen. On: the frame ' +
      'holds Low and High at once, so turning up the heat lifts the whole line ' +
      '\u2014 but the dip shrinks to a fifth of it. It cannot be both</div>' +
    row('devAlignTau',  'Turn settles in',  0.05, 1,   0.01, alignTau,  '#ffd84d') +
    row('devAlignLead', 'Turn starts at',   1,    4,   0.1,  alignLead, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">how long a molecule takes to ' +
      'come round to face its partner, and how far out it starts. It eases in ' +
      'and out of its tumble either way</div>' +
    row('devHeatShow', 'Heat lifts motion', 0, 1, 0.05, motionHeatShow, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">how far the motion line rises ' +
      'when you turn the heat up. 0 holds it still; 1 is raw, and Low to Med ' +
      'alone is a whole panel. The dip keeps its size either way</div>' +
    row('devFollowPad', 'Followed: headroom', 0, 0.6, 0.01, followAxisPad, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">how bright the followed atom ' +
      'burns, and how much room is left above and below its curve</div>' +
    row('devTakes', 'Reactant takes in',  0.05, 1, 0.05, reactantTakes,    '#ffd84d') +
    row('devPace',  'Judged by own pace', 0,    1, 0.05, reactantRelative, '#ffd84d') +
    // NO ACTIVATION DIAL. Each reaction's activation energy is a dialled-in
    // number in REACTIONS, not something to be turned at run time: a slider on
    // it writes whichever reaction happens to be loaded, so every value in the
    // table is one stray drag from being something else.
    '<div style="opacity:0.45;font-size:10px;">how hard a hit counts for a ' +
      'REACTANT. TAKES IN is the share of each hit its bond keeps \u2014 lower ' +
      'breaks slower. OWN PACE judges the hit against how fast that molecule ' +
      'normally moves: at 0 a High hit counts 9\u00d7 a Low one and everything ' +
      'breaks at once; turn it up and the three temperatures become three ' +
      'rates. Neither moves the energy books. It ships at 0, because blocking ' +
      'MED needs the full 2.25\u00d7 gap this gives; a reaction may still ' +
      'override it, and none currently does</div>' +
    row('devRecombRange', 'Attractive reach', 1.2, 8, 0.1, recombRange, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">how far out two atoms that could ' +
      'bond start pulling on each other, in contact widths. Wider does not ' +
      'make them join sooner \u2014 the well is far too shallow for that \u2014 but it ' +
      'is what makes the pull VISIBLE, and it turns each molecule\u2019s open slot ' +
      'to face its partner earlier</div>' +
    row('devSceneZoom', 'View zoom', 0.25, 1, 0.05, sceneZoom, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">this tab only; no atom, speed or ' +
      'threshold changes. 0.5 is 4× the area, so it wants ~4× the molecules ' +
      'to keep the pace</div>' +
    row('devH2', 'H\u2082 molecules', 0, COMPOSITION_MAX, 1, COMPOSITION_DEFAULT.H2, '#ffd84d') +
    row('devO2', 'O\u2082 molecules', 0, COMPOSITION_MAX, 1, COMPOSITION_DEFAULT.O2, '#ffd84d') +
    row('devHe', 'He atoms',       0, COMPOSITION_MAX, 1, COMPOSITION_DEFAULT.He, '#ffd84d') +
    row('devCH4', 'CH₄ molecules', 0, COMPOSITION_MAX, 1,
        COMPOSITION_DEFAULT.CH4, '#ffd84d') +
    row('devNH3', 'NH₃ molecules', 0, COMPOSITION_MAX, 1,
        COMPOSITION_DEFAULT.NH3, '#ffd84d') +
    row('devN2H4', 'N₂H₄ molecules', 0, COMPOSITION_MAX, 1,
        COMPOSITION_DEFAULT.N2H4, '#ffd84d') +
    row('devShWobA',  'Shell drift', 0, 0.4, 0.005, shellWobbleAmp, '#ffd84d') +
    row('devShWobHz', 'Drift speed', 0, 3,   0.02,  shellWobbleHz,  '#ffd84d') +
    row('devShShake', 'Shell shake', 0, 1.5, 0.05,  shellShake,     '#ffd84d') +
    row('devBondDot', 'Bond pair glow', 1, 3, 0.1, bondDotGain, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">a shared pair sits where the ' +
      'field lobe is brightest. This lifts those dots clear of it; lone pairs ' +
      'are left alone</div>' +
    '<div style="opacity:0.45;font-size:10px;">the only motion in the shells ' +
      'view — each electron drifting about its seat, not lapping the ring. ' +
      'At 0 a paused scene looks switched off rather than held</div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devStrong" checked style="margin:0">' +
      '<span>Strong products</span>' +
    '</label>' +
    '<div style="opacity:0.45;font-size:10px;margin-left:21px;">a finished ' +
      'product cannot break and cannot take energy into its fields. Ships ON ' +
      '\u2014 measured, a finished world holds 100% of the time with it and 68% ' +
      'without. The switch is here only so the two can be compared</div>' +
    row('devStretch', 'Hit opens bond to', 0, 3, 0.05, bondStretchGain, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">how far apart a BONKED molecule ' +
      'is drawn, in units of “their valence circles just stop overlapping”. ' +
      '1× is exactly touching at a full hit — the first setting where a gap ' +
      'actually appears — and 2× opens twice that. It tracks the same load ' +
      'as the colour, so it grows on the hit and settles back as the energy ' +
      'drains. Drawing only: the molecule stays rigid and no collision ' +
      'changes</div>' +
    row('devFreeWidth', 'Free-pair ribbon', 0.01, 0.25, 0.005, sbFreeWidth, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">Sandbox, SHOW ENERGY IN UNBONDED ' +
      'ATOMS: how wide each pair’s lobe is as a share of the gap it spans. ' +
      'A bond’s is 0.22; at anything like that the pairs merge into one ' +
      'pink mass instead of reading as pairs</div>' +
    row('devJoinFlash', 'New bond stays pink', 0, 3, 0.1, joinFlashSec, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">a join\u2019s own flash, held at ' +
      'full for the first 45% and then fading. A collision\u2019s flare is a ' +
      'tenth of this and was never meant to carry the moment a bond forms</div>' +
    row('devScatter', 'Collision scatter', 0, 1.2, 0.05, collisionScatter, '#ffd84d') +
    row('devWander',  'Speed wander',      0, 2,   0.05, speedWander,      '#ffd84d') +
    row('devDrift',   'Drift damping',     0, 6,   0.1,  driftDamp,        '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">what stops the products moving ' +
      'as one shoal. SCATTER turns each collision\u2019s relative velocity a ' +
      'random few degrees \u2014 the third dimension this sim does not have \u2014 and ' +
      'is exactly momentum- and energy-neutral. WANDER gives every molecule its ' +
      'own preferred speed, drifting, instead of one shared by all of them</div>' +
    row('devBreakEase', 'Last reactants go easier', 1, 8, 0.25, breakEaseMax, '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">divides a REACTANT\u2019s break ' +
      'threshold as its own kind runs out \u2014 1\u00d7 at full population, this much ' +
      'by the last one. Changes WHEN a bond goes, never what the break is ' +
      'worth: the step in the fields bar is the same size either way. 1 is off</div>' +
    row('devBreakH', 'Bond capacity',  0.5, 12, 0.25, breakEnergy, '#ffd84d') +
    row('devVibTau', 'Vibration hold', 0.3, 8,  0.1,  VIB_TAU,     '#ffd84d') +
    '<div style="opacity:0.45;font-size:10px;">how many hits a bond takes and ' +
      'how long it holds the heat — between them, whether the scene comes ' +
      'apart at all</div>' +
    '<div style="height:1px;background:rgba(255,216,77,0.4);margin:13px 0 2px;"></div>' +
    row('devConv', 'Collision \u2192 bond', 0, 0.9, 0.05, fieldConvert, '#c46cff') +
    '<div id="devConvNote" style="opacity:0.45;font-size:10px;"></div>' +
    row('devDrag', 'Loaded bond slows it', 0, 0.9, 0.05, vibDrag, '#c46cff') +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    '<div style="font-size:9px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.4;margin-top:8px;">' +
      'Valence electrons</div>' +
    // THE TWELVE ELECTRON-PATH SLIDERS ARE GONE: speed, steering, roundness,
    // figure-8 width, the three jitters, ring radius, both lone radii and both
    // lone speeds. They tuned the shape of a path that the shipped view does
    // not draw — the shells view seats its electrons as DOTS and ignores the
    // walk entirely — so they were twelve controls over a picture nobody is
    // looking at, in the longest group in the panel. The variables keep their
    // tuned values; only the dials went. Git has them if the figure-8 is ever
    // the picture again.
    //
    // What is left here is the two feature SWITCHES, which turn a thing on and
    // off rather than tune a number.
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devCircles" style="margin:0">' +
      '<span>H₂ bond as two circles</span>' +
    '</label>' +
    '<div id="devCirclesNote" style="opacity:0.45;font-size:10px;margin-left:21px;"></div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devLone" checked style="margin:0">' +
      '<span>Lone pairs (non-bonding)</span>' +
    '</label>' +
    '<div id="devLoneNote" style="opacity:0.45;font-size:10px;margin-left:21px;"></div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devLoneBonded" checked style="margin:0">' +
      '<span>\u2026also on bonded atoms</span>' +
    '</label>' +
    '<div id="devLoneBondedNote" style="opacity:0.45;font-size:10px;margin-left:21px;"></div>' +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    // These four were under VALENCE ELECTRONS and are not about them: a
    // nucleus and the space-filling view. They only sat there because the
    // electron sliders were between them and a heading of their own.
    '<div style="font-size:9px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.4;margin-top:8px;">' +
      'Nucleus &amp; space-filling</div>' +
    row('devNucleus', 'Nucleus size', 0, 24, 1, nucleusDiameter, '#ff80b0') +
    row('devSphereA', 'Sphere opacity', 0.15, 1, 0.05, sphereOpacity, '#9fd0ff') +
    row('devSphereD', 'Sphere depth',   0,    1, 0.05, sphereDepth,   '#9fd0ff') +
    row('devSeamT',   'Seam tilt',      0,    1, 0.02, seamTilt,      '#9fd0ff') +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    '<div style="font-size:9px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.4;margin-top:8px;">' +
      'Bond breaking</div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devBreak" style="margin:0">' +
      '<span>Hard hits break bonds</span>' +
    '</label>' +
    '<div id="devBreakNote" style="opacity:0.45;font-size:10px;margin-left:21px;"></div>' +
    row('devColFull','Full pink at',    0.3, 1.2, 0.05, colourFull,   '#ffc24a') +
    row('devVibGlow','Heat glow',       0,   1, 0.05, VIB_GLOW,     '#ffc24a') +
    row('devBreakSlow','Fragments slow to', 0.2, 1.2, 0.05, breakSlow,  '#ffc24a') +
    row('devMotionSlow','Speed follows graph', 0, 1, 0.05, motionSlowDepth, '#ffc24a') +
    row('devBreakK', 'Fragment kick',   0,   1, 0.02, breakKick,    '#ffc24a') +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devExactBreak" style="margin:0">' +
      '<span>Dissociation costs exactly D</span>' +
    '</label>' +
    '<div style="opacity:0.45;font-size:10px;margin-left:21px;">On, a break takes ' +
      'only the bond’s own energy, so the molecules agree with the bar chart. ' +
      'Off, “fragments slow to” runs and the slowdown is dramatised.</div>' +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    '<div style="font-size:9px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.4;margin-top:8px;">' +
      'Bar chart zero</div>' +
    row('devBarZero', 'Motion zero at', 0, 0.99, 0.01, barZeroAt, '#00e5ff') +
    row('devFieldsZero','Fields zero',   0, 3000, 50,  fieldsZeroKJ, '#00e5ff') +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    '<div style="font-size:9px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.4;margin-top:8px;">' +
      'Line graph</div>' +
    row('devGraphSmooth', 'Curve smoothing', 0, 1, 0.05, graphSmooth, '#00e5ff') +
    // The three curve dials are at the TOP of the panel, beside the full-curve
    // switch they are judged against. They are not repeated here: one
    // variable, one control.
    '<div style="opacity:0.45;font-size:10px;">Averages each landmark towards its ' +
      'neighbours. The two ends stay put.</div>' +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    '<div style="font-size:9px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.4;margin-top:8px;">' +
      'Recombination</div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devRecomb" style="margin:0">' +
      '<span>Atoms recombine as water</span>' +
    '</label>' +
    '<div id="devRecombNote" style="opacity:0.45;font-size:10px;margin-left:21px;"></div>' +
    row('devRecombDelay', 'Opens after last break', 0, 2, 0.05, recombOpenDelay, '#4dff9f') +
    row('devFragHold', 'Broken pieces wait', 0, 2, 0.05, fragmentHold, '#4dff9f') +
    row('devRecombPull', 'Pull',  0, 2000, 20,  recombPull,  '#4dff9f') +
    row('devJoinForm',  'Snap glides in', 0, 0.6, 0.01, joinFormSec, '#4dff9f') +
    row('devRecombAlign','Turns to fit',  0, 60,  1,    recombAlign, '#4dff9f') +
    row('devJoinVib',   'New bond keeps', 0, 0.9, 0.05, joinVibCap,  '#4dff9f') +
    row('devWaterPivot', 'Water pivot', 0, 0.6, 0.01, waterPivot, '#4dff9f') +
    row('devStrongFlare','Strong flash', 0.1, 2, 0.05, strongFlareSec, '#4dff9f') +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    '<div style="font-size:9px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.4;margin-top:8px;">' +
      'Energy in fields</div>' +
    '<label style="display:flex;justify-content:space-between;align-items:center;margin:9px 0 3px;">' +
      '<span>Colour ramp</span>' +
      '<select id="devRamp" style="background:#141822;color:#cfe3ff;border:1px solid #2a3344;' +
        'border-radius:4px;font:inherit;font-size:11px;padding:1px 3px;">' +
        Object.keys(FIELD_STAGES).map(k =>
          '<option value="' + k + '"' + (k === fieldRamp ? ' selected' : '') + '>' + k + '</option>').join('') +
      '</select>' +
    '</label>' +
    row('devStageG',  'Cold-stage hold', 0.6,  3,   0.1,  FIELD_STAGE_GAMMA, '#46a5ff') +
    row('devLobeW',   'Lobe width',      0.1,  0.8, 0.02, FIELD_WIDTH, '#46a5ff') +
    row('devLobeGain','Lobe brightness', 0.5,  4,   0.1,  FIELD_GAIN,  '#46a5ff') +
    row('devFlare',   'Flare on impact', 0,    5,   0.1,  FLARE_GAIN,  '#46a5ff') +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    '<div style="font-size:9px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.4;margin-top:8px;">' +
      'Scene</div>' +
    row('devBgLift',  'Scene lift',      0,   60,  1,    bgLift,           '#9fb0ff') +
    '<div style="opacity:0.45;font-size:10px;">how far the background sits above ' +
      'the theme’s near-black. 0 is the old floor, on which a CPK-black ' +
      'carbon is a hole rather than a colour</div>' +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    '<div style="font-size:9px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.4;margin-top:8px;">' +
      'One Bond tab</div>' +
    row('devBLobeW',  'Lobe width',      0.1,  0.8, 0.02, BOND_FIELD_WIDTH, '#7b6fff') +
    row('devBLobeG',  'Lobe brightness', 0.3,  3,   0.05, BOND_FIELD_GAIN,  '#7b6fff') +
    row('devBAlpha',  'Edge fade',       0.4,  4,   0.1,  BOND_ALPHA_POW,   '#7b6fff') +
    '<div style="opacity:0.45;font-size:10px;">One Bond and Sandbox only. How ' +
      'sharply the lobe goes transparent below the knee (' + BOND_ALPHA_KNEE +
      '), which is what dissolves the straight cut at each nucleus. It no ' +
      'longer touches the rest of the ramp — above the knee these tabs are ' +
      'as bright as the Reactions world</div>' +
    '<div style="opacity:0.45;font-size:10px;">higher = fainter edges, so the ' +
      'lobe\u2019s flat cut at each nucleus stops showing</div>' +
    row('devBFloor',  'Lobe at rest',    0,    1,   0.05, BOND_FIELD_FLOOR, '#7b6fff') +
    row('devBBoost',  'Stretch boost',   0.5,  3,   0.05, BOND_FIELD_BOOST, '#7b6fff') +
    row('devBGamma',  'Depth contrast',  0.3,  1,   0.05, bondShownGamma,   '#7b6fff') +
    '<div style="opacity:0.45;font-size:10px;">how hard a deep bond outshines a ' +
      'shallow one. 1 = brightness strictly proportional to the well depth, ' +
      'which buries C–O next to C=O; lower compresses the range</div>' +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    '<div style="font-size:9px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.4;margin-top:8px;">' +
      'Shells view</div>' +
    row('devLoneArc', 'Lone pairs outward', 0.15, 1, 0.05, loneArcFrac,  '#7bffd0') +
    '<div style="opacity:0.45;font-size:10px;">share of the ring a bonded ' +
      'atom\u2019s non-bonding electrons sit on, centred away from the bond; ' +
      '1 = all the way round</div>' +
    row('devShHold',  'One Bond centre hold', 0.01, 1, 0.01, bondCentreHold, '#7bffd0') +
    row('devArrowLen', 'One Bond arrow length', 0.1, 1.5, 0.05, bondArrowLen, '#ffd84d') +
    row('devSquishGlow', 'One Bond squeeze glow', 0, 8, 0.25, bondSquishGlow, '#c46cff') +
    row('devSquishSize', 'One Bond squeeze size', 0, 6, 0.25, bondSquishSize, '#c46cff') +
    '<div style="opacity:0.45;font-size:10px;">One Bond only \u2014 the shells ' +
      'view seats its bonding electrons outright</div>' +
    '<div style="height:1px;background:rgba(255,255,255,0.12);margin:11px 0 2px;"></div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devEqui" checked style="margin:0">' +
      '<span>Heavy molecules start slower</span>' +
    '</label>' +
    '<div id="devEquiNote" style="opacity:0.45;font-size:10px;margin-left:21px;"></div>' +
    row('devMassVis', 'Show of that', 0, 0.5, 0.05, massVisual, '#7fdbe8') +
    '<div id="devMassVisNote" style="opacity:0.45;font-size:10px;"></div>' +
    '<label style="display:flex;align-items:center;gap:7px;margin:9px 0 2px;cursor:pointer;">' +
      '<input type="checkbox" id="devBand" checked style="margin:0">' +
      '<span>Hold speeds in the band</span>' +
    '</label>' +
    '<div id="devBandNote" style="opacity:0.45;font-size:10px;margin-left:21px;"></div>' +
    '<div style="margin-top:10px;opacity:0.45;font-size:10px;">' +
      'Restitution ' + RESTITUTION.toFixed(2) + ' \u2014 collisions are elastic</div>';
  document.body.appendChild(panel);

  // Composition sliders respawn the world; the look sliders only change drawing.
  const bind = (id, apply, respawn, fmt = String) => {
    const sl  = panel.querySelector('#' + id);
    const val = panel.querySelector('#' + id + 'Val');
    sl.addEventListener('input', () => {
      const v = parseFloat(sl.value);
      apply(v);
      val.textContent = fmt(v);
      if (respawn) spawnWorld();
    });
  };
  bind('devH2',    v => composition.H2 = v, true);
  bind('devO2',    v => composition.O2 = v, true);
  bind('devHe',    v => composition.He = v, true);
  bind('devCH4', v => composition.CH4 = v, true);
  bind('devNH3', v => composition.NH3 = v, true);
  bind('devN2H4', v => composition.N2H4 = v, true);
  bind('devConv', v => {
    fieldConvert = v;
    const n = panel.querySelector('#devConvNote');
    if (n) n.textContent = v === 0
      ? 'Elastic \u2014 nothing heats, so nothing ever breaks'
      : Math.round(v * 100) + '% of each hit leaves the motion for the bond';
  }, false, v => Math.round(v * 100) + '%');
  bind('devDrag', v => vibDrag = v, false, v => v === 0 ? 'off' : '-' +
       Math.round((1 - Math.sqrt(1 - v)) * 100) + '% at full');
  bind('devShWobA', v => shellWobbleAmp = v, false,
       v => v > 0 ? Math.round(v * 100) + '% of the shell' : 'still');
  bind('devShWobHz', v => shellWobbleHz = v, false,
       v => v > 0 ? v.toFixed(2) + '×' : 'frozen');
  bind('devShShake', v => shellShake = v, false,
       v => v > 0 ? Math.round(v * 100) + '% of the drift' : 'smooth');
  bind('devBondDot', v => bondDotGain = v, false,
       v => v > 1 ? v.toFixed(1) + '×' : 'same as lone');
  // TUNING ONLY: draw the whole curve at every temperature, so the two sliders
  // above can be judged without heating the world first. Drawing alone — the
  // gate, the clamp and the physics are untouched.
  const fullCurveCb = panel.querySelector('#devFullCurve');
  fullCurveCb.checked = graphAlwaysFull;
  fullCurveCb.addEventListener('change', () => {
    graphAlwaysFull = fullCurveCb.checked;
    drawEnergyGraph();
  });
  const strongCb = panel.querySelector('#devStrong');
  strongCb.checked = strongWater;
  strongCb.addEventListener('change', () => setStrongProducts(strongCb.checked));
  const followCb = panel.querySelector('#devFollow');
  followCb.checked = followOn;
  followCb.addEventListener('change', () => {
    followOn = followCb.checked;
    // Switching it off lets the atom go, so turning it back on does not resume
    // following something chosen minutes ago in a world that has moved on.
    if (!followOn) followUid = 0;
    forgetReplay();
    canvas.style.cursor = followOn && reactionsOn() ? 'crosshair' : '';
    syncReplayBtn();
  });
  bind('devJoinFlash', v => joinFlashSec = v, false,
       v => v > 0 ? v.toFixed(1) + ' s' : 'off');
  bind('devScatter', v => collisionScatter = v, false,
       v => v > 0 ? '\u00b1' + Math.round(v * 57.3) + '\u00b0' : 'off');
  bind('devDrift', v => driftDamp = v, false,
       v => v > 0 ? v.toFixed(1) + '/s' : 'off');
  bind('devWander', v => speedWander = v, false,
       v => v > 0 ? '\u00b1' + Math.round(SPEED_SIGMA * v * 100) + '% of nominal' : 'one speed');
  bind('devBreakEase', v => breakEaseMax = v, false,
       v => v > 1 ? '\u00f7' + v.toFixed(2) + ' by the last' : 'off');
  bind('devBreakH', v => breakEnergy = v, false, v => v.toFixed(2));
  bind('devColFull', v => colourFull = v, false, v => Math.round(v * 100) + '% of cap');
  bind('devStretch', v => bondStretchGain = v, false, v => v.toFixed(2) + '\u00d7');
  bind('devFreeWidth', v => sbFreeWidth = v, false, v => v.toFixed(3));
  bind('devVibTau', v => VIB_TAU     = v, false, v => v.toFixed(1) + ' s');
  bind('devVibGlow', v => VIB_GLOW   = v, false, v => v.toFixed(2));
  bind('devBarZero', v => { barZeroAt = v; anchorBarScale(); }, false,
       v => v > 0 ? Math.round(v * 100) + '% of Low\u2019s motion' : 'true zero');
  bind('devFieldsZero', v => fieldsZeroKJ = v, false, v => Math.round(v) + ' kJ/mol');
  // Writes the reaction ON SCREEN, not a global the reaction would override —
  // and `setReaction` re-reads it, so the dial is never showing one reaction's
  // number over another's picture. The shipped values live in REACTIONS.
  bind('devCurveGain', v => { currentReaction().curveGain = v; drawEnergyGraph(); }, false,
       v => v.toFixed(2) + '\u00d7');
  bind('devGFStart', v => { currentReaction().fieldsStart = v; drawEnergyGraph(); }, false,
       v => (v > 0 ? '+' : '') + Math.round(v * 100) + '% of chart');
  bind('devGMStart', v => {
    const r = currentReaction();
    (r.motionStartAt || (r.motionStartAt = {}))[tempLevel] = v;
    drawEnergyGraph();
  }, false,
       v => (v > 0 ? '+' : '') + Math.round(v * 100) + '% of chart');
  bind('devGFDelta', v => { currentReaction().fieldsDrop = v; drawEnergyGraph(); }, false,
       v => v === 0 ? 'measured' : (v > 0 ? '+' : '') + Math.round(v * 100) + '% of chart');
  bind('devGraphSmooth', v => graphSmooth = v, false,
       v => v > 0 ? Math.round(v * 100) + '%' : 'raw steps');
  bind('devRecombPull', v => recombPull  = v, false, v => Math.round(v) + ' px/s²');
  bind('devRecombDelay', v => recombOpenDelay = v, false, v => v.toFixed(2) + ' s');
  bind('devFragHold', v => fragmentHold = v, false, v => v > 0 ? v.toFixed(2) + ' s' : 'off');
  bind('devRecombRange', v => recombRange = v, false, v => v.toFixed(1) + '× natural');
  const replayCb = panel.querySelector('#devReplay');
  replayCb.checked = replayOn;
  replayCb.addEventListener('change', () => {
    replayOn = replayCb.checked;
    if (!replayOn && replay.playing) stopReplay();
    syncReplayBtn();
  });
  // Two switches on one variable drift apart the moment either moves, so the
  // dev one mirrors the one in VISUALS rather than being a second opinion.
  const mirrorReplay = () => { replayCb.checked = replayOn; };
  document.getElementById('replayOnBox').addEventListener('change', mirrorReplay);
  mirrorReplay();
  bind('devReplayRate', v => replayRate = v, false,
       v => Math.round(v * 100) + '% speed');
  bind('devReplayZoom', v => replayZoom = v, false, v => v.toFixed(1) + '\u00d7');
  bind('devReplayBanner', v => replayBannerPx = v, false, v => Math.round(v) + ' px');
  bind('devReplayBlink', v => replayBlinkSec = v, false, v => v.toFixed(1) + ' s per blink');
  bind('devReplayHold', v => replayCooldown = v, false,
       v => v > 0 ? v.toFixed(1) + ' s' : 'every moment');
  bind('devReplayDetail', v => replayDetail = v, false,
       v => v >= 1 / FIELD_SCALE['hi-res'] - 0.01
              ? v.toFixed(1) + '\u00d7 \u2014 one buffer pixel per screen pixel'
              : v > 1 ? v.toFixed(1) + '\u00d7 the field buffer' : 'same as the sim');
  bind('devActivation', v => activationGuess = v, false, v => v.toFixed(2) + '\u00d7');
  bind('devFollowGlow', v => followGlow = v, false,
       v => v > 0 ? Math.round(v * 100) + '%' : 'off');
  const toroidCb = panel.querySelector('#devToroid');
  toroidCb.checked = toroidWorld;
  toroidCb.addEventListener('change', () => {
    toroidWorld = toroidCb.checked;
    // Anything sitting in a wall when the walls go away is simply inside the
    // box now, so nothing has to be moved; wrapping happens on the next step.
    logAction('Asteroids box ' + (toroidWorld ? 'on' : 'off'));
  });
  const spanCb = panel.querySelector('#devMotionSpan');
  spanCb.checked = motionAxisSpansSpeeds;
  spanCb.addEventListener('change', () => { motionAxisSpansSpeeds = spanCb.checked; });
  bind('devAlignTau',  v => alignTau = v,  false, v => v.toFixed(2) + ' s');
  bind('devAlignLead', v => alignLead = v, false, v => v.toFixed(1) + '\u00d7 the pull');
  bind('devHeatShow', v => motionHeatShow = v, false,
       v => v > 0 ? Math.round(v * 100) + '%' : 'held still');
  bind('devFollowPad', v => followAxisPad = v, false,
       v => v > 0 ? Math.round(v * 100) + '%' : 'tight');
  bind('devTakes',  v => reactantTakes = v, false,
       v => v >= 1 ? 'all of it' : Math.round(v * 100) + '% of a hit');
  bind('devPace',   v => reactantRelative = v, false,
       v => v > 0 ? 'temp^' + (2 - 2 * v).toFixed(2) + ' per hit' : 'absolute');
  bind('devJoinForm', v => joinFormSec = v, false,
       v => v > 0 ? v.toFixed(2) + ' s' : 'instantly');
  bind('devRecombAlign', v => recombAlign = v, false,
       v => v > 0 ? v.toFixed(1) + ' rad/s' : 'off');
  bind('devJoinVib', v => joinVibCap = v, false,
       v => Math.round(v * 100) + '% of break');
  // The pivot only takes effect on waters built after it changes, so existing
  // ones are rebuilt in place — otherwise the slider does nothing until the
  // next join and it is impossible to judge by eye.
  bind('devWaterPivot', v => { waterPivot = v; rebuildWaterPivots(); }, false,
       v => v.toFixed(2) + (Math.abs(v - WATER_PIVOT_TRUE) < 0.005 ? ' (true)' : ' of O→HH'));
  bind('devStrongFlare', v => strongFlareSec = v, false, v => v.toFixed(2) + ' s');

  // Recombination on/off, and whether it has opened yet
  const rec = panel.querySelector('#devRecomb');
  const recNote = panel.querySelector('#devRecombNote');
  const syncRecNote = () => {
    recNote.textContent = !recombineOn ? 'Atoms stay apart once broken'
      : recombLatched && world.time < recombOpenAt ? 'Every molecule apart; opening shortly'
      : recombLatched ? 'Open — H + O make OH, OH + H make water'
      : 'Waiting for every original molecule to come apart';
  };
  rec.checked = recombineOn;
  syncRecNote();
  setInterval(() => { if (panel.style.display !== 'none') syncRecNote(); }, 500);
  rec.addEventListener('change', () => {
    recombineOn = rec.checked;
    syncRecNote();
    logAction('Recombination ' + (recombineOn ? 'on' : 'off'));
  });
  bind('devBreakSlow', v => breakSlow = v, false,
       v => v.toFixed(2) + '\u00d7 (' + (v * Math.SQRT2).toFixed(2) + '\u00d7 parent)');
  bind('devBreakK', v => breakKick     = v, false, v => v.toFixed(2) + '\u00d7');
  bind('devMotionSlow', v => motionSlowDepth = v, false, v => Math.round(v * 100) + '%');
  bind('devNucleus', v => nucleusDiameter = v, false, v => v + ' px');
  bind('devSphereA', v => sphereOpacity = v, false, v => v.toFixed(2));
  bind('devSphereD', v => sphereDepth   = v, false, v => v.toFixed(2));
  bind('devSeamT',   v => seamTilt      = v, false, v => v.toFixed(2));
  // The field look was dialled in against the picture, so it stays adjustable
  bind('devStageG',   v => { FIELD_STAGE_GAMMA = v; setFieldRamp(fieldRamp); },
       false, v => v.toFixed(1));
  bind('devLobeW',    v => FIELD_WIDTH = v, false, v => v.toFixed(2));
  bind('devLobeGain', v => FIELD_GAIN  = v, false, v => v.toFixed(1));
  bind('devFlare',    v => FLARE_GAIN  = v, false, v => v.toFixed(1));
  bind('devBLobeW',   v => BOND_FIELD_WIDTH = v, false, v => v.toFixed(2));
  bind('devBLobeG',   v => BOND_FIELD_GAIN  = v, false, v => v.toFixed(2));
  bind('devBAlpha',   v => { BOND_ALPHA_POW = v; buildBondColormap(); },
       false, v => v.toFixed(1));
  bind('devBFloor',   v => BOND_FIELD_FLOOR = v, false, v => v.toFixed(2));
  bind('devBBoost',   v => BOND_FIELD_BOOST = v, false, v => v.toFixed(2));
  bind('devBGamma',   v => bondShownGamma = v, false, v => v.toFixed(2));
  // Changing the zoom resizes the box, so the molecules are carried with it the
  // same way a window resize carries them — otherwise zooming in leaves half
  // the world outside a wall.
  bind('devSceneZoom', v => { sceneZoom = v; restretchWorld(); }, false,
       v => v.toFixed(2) + '×');
  bind('devBgLift',   v => { bgLift = v; applySceneBg(); }, false, v => v.toFixed(0));
  bind('devLoneArc',  v => { loneArcFrac = v;
         for (const b of world.bodies) buildElectrons(b);
         if (bondTab.on) initBondElectrons(); },
       false, v => Math.round(v * 360) + '\u00b0');
  bind('devShHold',   v => bondCentreHold = v, false, v => v.toFixed(2));
  bind('devArrowLen', v => bondArrowLen = v, false, v => v.toFixed(2) + '\u00d7 r0');
  bind('devSquishGlow', v => bondSquishGlow = v, false, v => '+' + v.toFixed(2) + '\u00d7');
  bind('devSquishSize', v => bondSquishSize = v, false, v => '+' + v.toFixed(2) + '\u00d7');

  // Equipartition on/off, so both can be compared side by side
  const equi = panel.querySelector('#devEqui');
  const equiNote = panel.querySelector('#devEquiNote');
  const syncEquiNote = () => {
    equiNote.textContent = equipartition
      ? 'Equal kinetic energy \u2014 O\u2082 at \u00bc the speed of H\u2082'
      : 'Equal speed \u2014 O\u2082 at 16\u00d7 the energy of H\u2082';
  };
  equi.checked = equipartition;
  syncEquiNote();
  equi.addEventListener('change', () => {
    equipartition = equi.checked;
    syncEquiNote();
    spawnWorld();
    logAction('Equipartition ' + (equipartition ? 'on' : 'off'));
  });

  // How much of that mass difference is actually DRAWN. The energy total is
  // anchored from the true exponent either way, so this moves the picture only.
  const mvNote = panel.querySelector('#devMassVisNote');
  const syncMassVisNote = () => {
    const w = Math.pow(H2_MASS / 18, massVisual) / Math.pow(H2_MASS / 18, MASS_EXP_TRUE);
    mvNote.textContent = massVisual >= MASS_EXP_TRUE - 1e-9
      ? 'The truth: a water crosses at ⅓ of an H₂'
      : massVisual <= 1e-9
        ? 'Mass ignored — every species drawn at the same speed, so only heat moves it'
        : 'A water drawn ' + w.toFixed(1) + '× faster than the truth';
  };
  syncMassVisNote();
  bind('devMassVis', v => { massVisual = v; syncMassVisNote(); }, false,
       v => v >= MASS_EXP_TRUE - 1e-9 ? 'all of it' : v <= 1e-9 ? 'none' : v.toFixed(2));

  // Lone pairs on/off — H2 has none, so this only shows on O2 and water
  const lone = panel.querySelector('#devLone');
  const loneNote = panel.querySelector('#devLoneNote');
  const bonded = panel.querySelector('#devLoneBonded');
  const bondedNote = panel.querySelector('#devLoneBondedNote');
  const syncLoneNote = () => {
    loneNote.textContent = showLonePairs
      ? 'Free atoms show their full shell'
      : 'Bonding electrons only';
    bondedNote.textContent = lonePairsOnBonded
      ? 'O\u2082: 4 bonding + 8 lone'
      : 'O\u2082: 4 bonding only \u2014 free atoms keep theirs';
  };
  bonded.checked = lonePairsOnBonded;
  bonded.addEventListener('change', () => {
    lonePairsOnBonded = bonded.checked;
    for (const b of world.bodies) buildElectrons(b);
    syncLoneNote();
    logAction('Lone pairs on bonded atoms ' + (lonePairsOnBonded ? 'on' : 'off'));
  });
  lone.checked = showLonePairs;
  syncLoneNote();
  lone.addEventListener('change', () => {
    showLonePairs = lone.checked;
    syncLoneNote();
    logAction('Lone pairs ' + (showLonePairs ? 'on' : 'off'));
  });

  // Figure-8 against two rings, so the two readings of a bond can be compared
  const circles = panel.querySelector('#devCircles');
  const circlesNote = panel.querySelector('#devCirclesNote');
  const syncCirclesNote = () => {
    circlesNote.textContent = bondCircles
      ? 'A ring on each H, overlapping — width, swing and steering do not apply'
      : 'One figure-8 across the bond — two circles already, at roundness 1';
  };
  circles.checked = bondCircles;
  syncCirclesNote();
  circles.addEventListener('change', () => {
    bondCircles = circles.checked;
    syncCirclesNote();
    logAction('H₂ bond circles ' + (bondCircles ? 'on' : 'off'));
  });

  // Whether a bond stacks collision energy, and whether anything shows it
  const vmSel  = panel.querySelector('#devVibMode');
  const vmNote = panel.querySelector('#devVibModeNote');
  const syncVibModeNote = () => {
    vmNote.textContent =
      vibMode === 'none'   ? 'One hit carries a whole bond or the bond shrugs it off'
    : vibMode === 'hidden' ? 'Stacks and breaks as usual; no colour, no bar, no warning'
                           : 'Hits stack up to the bond’s order; colour and bars read it';
  };
  syncVibModeNote();
  vmSel.addEventListener('change', () => {
    setVibMode(vmSel.value);
    syncVibModeNote();
  });

  // Which colour ramp the field lobes use
  const ramp = panel.querySelector('#devRamp');
  ramp.addEventListener('change', () => {
    setFieldRamp(ramp.value);
    logAction('Field ramp ' + fieldRamp);
  });

  // Bond breaking on/off, and how hard a hit has to be
  const brk = panel.querySelector('#devBreak');
  const brkNote = panel.querySelector('#devBreakNote');
  const syncBreakNote = () => {
    brkNote.textContent = breakBonds
      ? 'One-way: the halves drift off as free atoms'
      : 'Molecules survive any hit';
  };
  brk.checked = breakBonds;
  syncBreakNote();
  brk.addEventListener('change', () => {
    breakBonds = brk.checked;
    syncBreakNote();
    logAction('Bond breaking ' + (breakBonds ? 'on' : 'off'));
  });

  // Whether a break takes the bond's own energy or the tuned dramatisation
  const xbr = panel.querySelector('#devExactBreak');
  xbr.checked = exactBreakCost;
  xbr.addEventListener('change', () => {
    exactBreakCost = xbr.checked;
    logAction('Exact dissociation cost ' + (exactBreakCost ? 'on' : 'off'));
  });

  // Speed band on/off — off is the pure elastic result
  const clamp = panel.querySelector('#devBand');
  const clampNote = panel.querySelector('#devBandNote');
  const syncBandNote = () => {
    clampNote.textContent = speedBandOn
      ? '\u00b1' + Math.round(SPEED_SIGMA * 100) + '% of nominal; surplus goes to spin'
      : 'Pure elastic \u2014 speeds free to run away';
  };
  clamp.checked = speedBandOn;
  syncBandNote();
  clamp.addEventListener('change', () => {
    speedBandOn = clamp.checked;
    syncBandNote();
    logAction('Speed band ' + (speedBandOn ? 'on' : 'off'));
  });

  let buf = '';
  document.addEventListener('keydown', (e) => {
    // IT HAS TO CLOSE AS WELL AS OPEN, and it did not — because the first
    // thing anyone does with an open dev panel is grab a slider, and a focused
    // slider is an INPUT, so every later keystroke was thrown away by a guard
    // meant for text fields. A range, a checkbox and a button are not places
    // anyone is typing, so only a real text entry stops the sequence now.
    const t = e.target, tag = t && t.tagName;
    const typing = tag === 'TEXTAREA' || tag === 'SELECT' ||
                   (tag === 'INPUT' &&
                    !['range', 'checkbox', 'radio', 'button', 'submit'].includes(t.type));
    if (typing) return;
    buf = (buf + e.key.toLowerCase()).slice(-3);
    if (buf === 'dev') {
      const open = panel.style.display === 'none';
      panel.style.display = open ? 'block' : 'none';
      // Hand the keyboard back on the way out, or the slider that still has
      // focus goes on answering the arrow keys over an invisible panel.
      if (!open && t && t.blur) t.blur();
      buf = '';
      logAction('Toggled dev panel');
    }
  });
})();
