/* What there is to do: the course, the Ambidextrous track, challenges and
   the concert season. Pieces are referred to by id, or built as variants. */
(function () {
  const { Patterns, Music } = window.Podium;

  const FOUNDATIONS = [
    { id: 'stance', title: 'Stance & ready position', skill: 'Posture', kind: 'stance',
      goal: 'Hold your baton hand in the ready position for 2 seconds.',
      teach: ['Stand (or sit tall) so the camera sees you from the waist up, shoulders level.',
        'Your baton hand rests in front of you, beside your chest, elbow relaxed and slightly away from your body.',
        'This is the ready position. Every piece starts here, and the orchestra watches it for the first breath.'] },
    { id: 'ictus', title: 'The ictus', skill: 'Beat', kind: 'guided', meter: 1, tempo: 60, bars: 16,
      goal: 'Bounce the baton on each click, 16 times.',
      teach: ['The ictus is the exact moment a beat happens: the bottom of a downward stroke, where the baton bounces.',
        'Drop the hand with a little weight, as if bouncing a ball, then let it rebound.',
        'Arrive at the bottom exactly on each click. The rebound tells the players the next beat is coming.'] },
    { id: 'two', title: 'Conducting in 2', skill: 'Pattern', kind: 'guided', meter: 2, piece: 'mozart', tempo: 80,
      goal: 'Follow the ghost baton through Mozart’s theme in 2.',
      teach: Patterns.BEAT_HINTS[2].concat(['The ghost baton shows the path. Match its bounces with yours.']) },
    { id: 'three', title: 'Conducting in 3', skill: 'Pattern', kind: 'guided', meter: 3, piece: 'minuet', tempo: 88,
      goal: 'Follow the ghost through the Minuet in G.',
      teach: Patterns.BEAT_HINTS[3].concat(['Think “down, out, up”. That shape is a triangle.']) },
    { id: 'four', title: 'Conducting in 4', skill: 'Pattern', kind: 'guided', meter: 4, piece: 'ode', tempo: 84,
      goal: 'Follow the ghost through Ode to Joy.',
      teach: Patterns.BEAT_HINTS[4].concat(['Think “down, in, out, up”. Beat 3 is the widest; beat 4 prepares the next bar.']) },
    { id: 'tempo', title: 'Hold the tempo', skill: 'Tempo', kind: 'guided', meter: 4, tempo: 108, bars: 10, clickBars: 2, ghostBars: 2,
      goal: 'The click and ghost stop after 2 bars. Keep the tempo for 8 more.',
      teach: ['A conductor carries the tempo inside. No click will help you on the podium.',
        'Listen to two bars of clicks at 108 BPM, then keep going in silence, in 4.',
        'You are scored on how closely your beats stay on the original grid.'] },
    { id: 'dynamics', title: 'Size is volume', skill: 'Dynamics', kind: 'guided', meter: 4, piece: 'ode', tempo: 84, scoreDynamics: true,
      goal: 'Follow the dynamic markings in Ode to Joy with your gesture size.',
      teach: ['The size of your beat tells the orchestra how loud to play.',
        'p (piano, soft): small beats, close to your body. f (forte, loud): big, full-arm beats.',
        'Watch the marking in the corner of the stage and change your size when it changes.'] },
    { id: 'lead2', title: 'Lead: Ah vous dirai-je', skill: 'Leading', kind: 'lead', piece: 'mozart',
      goal: 'The orchestra now follows you. Start it, keep it steady, finish the piece.',
      teach: ['From here on, the orchestra plays at YOUR tempo. Each beat moves the music forward; stop, and it waits.',
        'To start: from the ready position, give one preparatory beat in the tempo you want, then the downbeat.',
        'Keep beating in 2 at about 92 BPM until the end.'] },
    { id: 'lead3', title: 'Lead: Minuet in G', skill: 'Leading', kind: 'lead', piece: 'minuet',
      goal: 'Lead the Minuet in 3 at about 100 BPM.',
      teach: ['Give your preparatory beat in tempo, so the orchestra knows how fast to play from the first note.',
        'Make beat 2 travel clearly outward. That is how players tell beat 2 from beat 3.',
        'Watch the orchestra below the stage: each section lights up as it plays.'] },
    { id: 'lead4', title: 'Lead: Ode to Joy', skill: 'Leading', kind: 'lead', piece: 'ode', scoreDynamics: true,
      goal: 'Lead Ode to Joy in 4, with its dynamics, at about 96 BPM.',
      teach: ['Now combine everything: a clear pattern in 4, a steady tempo, and gesture size for dynamics.',
        'Bars 1–4 p, bars 5–8 mf, bars 9–12 p, bars 13–16 f.',
        'Build up to a big, full forte for the last phrase.'] },
    { id: 'largo', title: 'Lead: Largo, rit. & fermata', skill: 'Expression', kind: 'lead', piece: 'largo', scoreDynamics: true,
      goal: 'Lead Dvořák’s Largo slowly, slow down in bar 7, hold the last chord, then cut off.',
      teach: ['Slow music needs a smooth, connected beat. Keep the baton moving between beats.',
        'Ritardando (rit.) from bar 7: make each beat a little longer than the last.',
        'Fermata: on the final chord, stop beating and hold your hand still. The orchestra holds as long as you do.',
        'Cut-off: after 2–4 seconds, give one small, clear beat. The orchestra stops on it.'] },
  ];

  const FREE = 'Your free hand is the one without the baton.';
  const AMBIDEXTROUS = [
    { id: 'a-mirror', title: 'Mirror image', skill: 'Both hands', kind: 'guided', meter: 4, tempo: 72, bars: 8, free: 'mirror', needsCamera: true,
      goal: 'Beat in 4 with the baton while your free hand mirrors it.',
      teach: [FREE, 'Mirroring is the first step to using two hands: the free hand draws the same pattern, reflected, like your image in a mirror.',
        'When the baton crosses inward on beat 2, the free hand crosses inward too, from its own side.',
        'Conductors use mirroring sparingly, for big moments. Here it builds coordination.'] },
    { id: 'a-still', title: 'Independence', skill: 'Both hands', kind: 'guided', meter: 4, piece: 'canon', tempo: 60, free: 'still', needsCamera: true,
      goal: 'Keep time with the baton while your free hand stays calm and still.',
      teach: [FREE, 'The free hand should be free: it must not copy the baton by accident.',
        'Rest it in front of you at chest height, relaxed, palm slightly up, while the baton keeps beating through the Canon.',
        'If it starts to bounce along, notice it and let it settle.'] },
    { id: 'a-cues', title: 'Cueing the sections', skill: 'Both hands', kind: 'lead', piece: 'ode-cues',
      goal: 'Lead Ode to Joy and bring in the horns, timpani and brass with your free hand.',
      teach: [FREE, 'A cue tells a section “you’re on”. Look ahead: the section blinks on the orchestra map before it enters.',
        'To cue, lift your free hand quickly up to about shoulder height, up to two beats before the entry.',
        'Miss a cue and the section stays silent. Cue them late and they come in late.',
        'Using the mouse? Hold Shift to raise your free hand.'] },
    { id: 'a-cresc', title: 'Free-hand dynamics', skill: 'Both hands', kind: 'guided', meter: 4, piece: 'ode-hairpins', tempo: 84, free: 'cresc',
      goal: 'Shape crescendos and diminuendos with your free hand while the baton keeps time.',
      teach: [FREE, 'Here the orchestra’s volume follows your free hand: palm rising for a crescendo, sinking for a diminuendo.',
        'Bars 1–4 cresc., 5–8 dim., 9–12 cresc., 13–16 stay forte.',
        'The meter at the side of the stage shows your level and the target.',
        'Using the mouse? Hold Arrow Up or Arrow Down to move your free hand.'] },
    { id: 'a-both', title: 'Two hands, one orchestra', skill: 'Both hands', kind: 'lead', piece: 'canon-cues', scoreDynamics: true,
      goal: 'Lead Pachelbel’s Canon: baton for time, free hand for the horn and timpani cues.',
      teach: [FREE, 'Everything together: a smooth 4 with the baton, dynamics through gesture size, and cues with the free hand.',
        'The horns enter at bar 5 and the timpani at bar 9.'] },
  ];

  const CHALLENGES = [
    { id: 'c-rush', title: 'The runaway orchestra', skill: 'Control', kind: 'lead', piece: 'mozart', unruly: { drift: 0.05 },
      goal: 'This orchestra speeds up every bar. Hold it at 92 BPM.',
      teach: ['The orchestra no longer waits for you: it plays on, and it keeps rushing.',
        'Each of your beats pulls it back toward your tempo. Firm, steady beats win.'] },
    { id: 'c-drag', title: 'The sleepy orchestra', skill: 'Control', kind: 'lead', piece: 'minuet', unruly: { drift: -0.05 },
      goal: 'This orchestra slows down every bar. Keep it at 100 BPM.',
      teach: ['The orchestra drags behind. Keep your beats light, energetic and on time to carry it forward.'] },
    { id: 'c-tempi', title: 'Change of pace', skill: 'Tempo', kind: 'lead', piece: 'ode-tempi',
      goal: 'Follow three tempo markings: Moderato 88, Più mosso 116, Allargando 72.',
      teach: ['Tempo markings tell you to change speed. The current one is shown at the top of the stage.',
        'Bars 1–8 Moderato (88), bars 9–12 Più mosso (116, faster), bars 13–16 Allargando (72, broader).',
        'Change clearly on the first beat of the new section.'] },
    { id: 'c-coaster', title: 'Dynamic roller-coaster', skill: 'Dynamics', kind: 'lead', piece: 'mozart-random', scoreDynamics: true,
      goal: 'The dynamics change every two bars, and they are different every time.',
      teach: ['Read the marking in the corner and react with your gesture size.',
        'pp tiny, p small, mp medium-small, mf medium, f big, ff huge.'] },
    { id: 'c-holds', title: 'Hold that note', skill: 'Expression', kind: 'lead', piece: 'greensleeves-holds',
      goal: 'Lead Greensleeves in 2 and hold the two fermatas.',
      teach: ['Greensleeves is in 6/8 but conducted in 2: each beat is a dotted quarter.',
        'Two fermatas are marked, at bar 8 and bar 12. When the stage shows “hold”, keep your hand still for about 2 seconds, then beat on.'] },
  ];

  const SEASON = [
    { id: 's-village', title: 'Village Hall', seats: 80, pieces: ['mozart', 'minuet'],
      desc: 'Your debut. A friendly audience of 80, folding chairs and a tea urn.' },
    { id: 's-conservatory', title: 'Conservatory Recital', seats: 200, pieces: ['greensleeves', 'ode'],
      desc: 'The students and their teachers are listening closely.' },
    { id: 's-cityhall', title: 'City Concert Hall', seats: 900, pieces: ['canon', 'minuet', 'largo'],
      desc: 'Velvet seats and a critic in row F. The Largo must end in perfect silence.' },
    { id: 's-festival', title: 'Summer Festival Finale', seats: 2400, pieces: ['mozart', 'canon', 'ode', 'largo'],
      desc: 'The big one. Four pieces, an open-air crowd of 2,400, and fireworks if you deserve them.' },
  ];

  // Build a piece (or variant) by id. Called fresh for every run.
  function piece(id) {
    switch (id) {
      case 'ode-cues': return Music.variant('ode', { id, short: 'Ode to Joy (with cues)', cues: [{ bar: 5, part: 'horn', label: 'Horns' }, { bar: 9, part: 'perc', label: 'Timpani' }, { bar: 13, part: 'hornmel', label: 'Brass melody' }], doublings: [{ fromBar: 13, voice: 'horn', part: 'hornmel', shift: -12 }], scoreDynamicsDefault: true });
      case 'ode-hairpins': return Music.variant('ode', { id, short: 'Ode to Joy (hairpins)', hairpins: [{ from: 1, to: 5, a: 0.2, b: 0.9, label: 'cresc.' }, { from: 5, to: 9, a: 0.9, b: 0.2, label: 'dim.' }, { from: 9, to: 13, a: 0.2, b: 0.9, label: 'cresc.' }, { from: 13, to: 17, a: 0.9, b: 0.9, label: 'f' }] });
      case 'ode-tempi': return Music.variant('ode', { id, short: 'Ode to Joy (tempo changes)', tempo: 88, tempoMarks: [{ bar: 1, bpm: 88, label: 'Moderato' }, { bar: 9, bpm: 116, label: 'Più mosso' }, { bar: 13, bpm: 72, label: 'Allargando' }] });
      case 'canon-cues': return Music.variant('canon', { id, short: 'Canon in D (with cues)', cues: [{ bar: 5, part: 'horn', label: 'Horns' }, { bar: 9, part: 'perc', label: 'Timpani' }] });
      case 'greensleeves-holds': return Music.variant('greensleeves', { id, short: 'Greensleeves (fermatas)', fermatas: [14, 23] });
      case 'mozart-random': { const base = Music.byId('mozart'); return Music.variant('mozart', { id, short: 'Ah vous dirai-je (roller-coaster)', dynamics: Music.randomDynamics(base) }); }
      default: return Music.byId(id);
    }
  }

  window.Podium.Content = { FOUNDATIONS, AMBIDEXTROUS, CHALLENGES, SEASON, piece };
})();
