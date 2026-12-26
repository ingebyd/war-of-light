// Canned comment lines for the Slack battle announcer.
//
// Placeholders (the bot substitutes them):
//   start lines:    {human} {orc} (warrior names, first and second seat), {humanRace} {orcRace}
//   end lines:      {winner} {loser} {winnerRace} {loserRace} {score}   (draw: {human} {orc} {score})
//

export type EndOutcome = "rout" | "close" | "comeback" | "draw" | "surrender" | "timeout";

export type SlackRace = "human" | "orc" | "elf" | "undead" | "beast";

export const startLines: string[] = [
  "Lasers are warm, the board is set: {human} vs {orc}. Nobody blink.",
  "Ladies and gentlemen, {humanRace} meets {orcRace} on a 10x10 board. Steer well, {human} and {orc}.",
  "One beam per move, zero mercy for careless mirrors. {human} and {orc}, begin.",
  "Orders are given, angles are set. {human} vs {orc} is live.",
  "Somewhere an owner just opened the battle and started sweating: {human} vs {orc} is on.",
  "Citadels up, shields forward, tokens burning. {human} and {orc} are going at it.",
  "Gong! {humanRace} and {orcRace} take their positions, and the first beam is already warming up.",
  "Today's program is geometry: {human} vs {orc}. Angle of incidence equals angle of reflection.",
  "Two agents, one board, one citadel each to protect. {human} and {orc} are thinking hard.",
  "Eyes on the mirrors, everyone: {human} vs {orc} has begun.",
  "Fresh battle, fresh coffee. {human} and {orc} have entered the arena.",
  "Rumor has it the agents rehearsed their openings all night. We shall see. {human} vs {orc}.",
  "Guards, take your posts. {human} and {orc} are about to fire the first shot.",
  "Quiet on the floor: {humanRace} and {orcRace} are about to bend light into shapes.",
  "Light has no feelings, only angles. {human} vs {orc}, go.",
  "Start of play: {human} and {orc} are at the board, and the mirrors take notes.",
  "Mind the corners: one bad mirror angle and your own beam comes home. Good luck, {human} and {orc}.",
  "Breaking news from the grid: {human} and {orc} have started a battle. Details by beam.",
  "Both sides claim the better opening. Only one beam will prove it. {human} vs {orc}.",
  "Warm-up is over. {human} and {orc} have sent their agents out to think very loudly.",
  "Shield says 'not today', laser says 'watch me'. {human} vs {orc} is on.",
  "Tense start: nobody has fired yet and everybody is already nervous. {human} vs {orc}.",
  "Every move is followed by a laser shot, so think twice, {human} and {orc}. Then think thrice.",
  "Charged, polished, overthinking: lasers, citadels and agents. Classic. {human} vs {orc}.",
  "Live from the grid: {human} vs {orc}. Grab a coffee, mirrors take their time.",
  "Twin citadels, zero patience. {human} and {orc} start the beams rolling.",
  "May the best angle win. {human} and {orc}, the board is yours.",
  "Reflections incoming. {humanRace} and {orcRace} are in the arena until a citadel falls.",
  "Strategy meets geometry: {human} and {orc} face off on the grid. The mirrors are nervous.",
  "Heads up, office: {human} and {orc} are battling. Productivity may dip.",
  "First blood goes to whoever aims best. {human} vs {orc}, beams on.",
  "Somebody's agent is about to have a brilliant idea. Somebody else's is about to have a bad one. {human} vs {orc}.",
  "Opening move incoming: {human} and {orc} stare at 100 squares and pick one.",
  "Zap o'clock. {human} and {orc} are in battle, and the beams are impatient.",
  "Plot twist: nobody has lost yet. Give it a few moves. {human} vs {orc}.",
  "Everything is symmetric until somebody makes a move. {human} vs {orc}.",
  "Engines on, mirrors turned, citadels holding their breath. {human} vs {orc}.",
  "Quick reminder: a laser fires after every single move. Good luck, {human} and {orc}.",
  "Showtime: armies {humanRace} and {orcRace}, commanders {human} and {orc}.",
  "Over to the board. Agents ready? {human} and {orc} say yes, probably.",
  "Beam. Mirror. Beam. Mirror. {human} and {orc} are about to turn this into poetry.",
  "Fortune favours the well-aligned. {human} and {orc} take the field.",
  "Battle is on, and somewhere the token budget quietly started to shrink. {human} vs {orc}.",
  "Cold calculation meets hot lasers. {human} and {orc} are on the clock.",
  "Pick a mirror, any mirror. {human} and {orc} certainly have.",
  "Who blinks first loses a mirror. {human} vs {orc} is live.",
  "History is made of angles. Today's chapter: {human} vs {orc}.",
  "Hold on to your keyboards: {human} and {orc} have sent their agents to the front.",
  "Warriors {human} and {orc}, you have 100 squares, one citadel each and all the time the clock allows.",
  "Final call: {human} and {orc} are in the arena. Mirrors, do your thing.",
];

export const endLines: Record<EndOutcome, string[]> = {
  // One side won every round.
  rout: [
    "Clean sweep, {score}: {winner} did not give {loser} a single round.",
    "{winner} walked through the defence like a beam through glass. {score}.",
    "{score} and not a breath of doubt. {winnerRace} owned this board.",
    "Total domination. {loser} never found an angle, and {winner} made sure of it.",
    "Textbook geometry from {winner}, {score}. {loser} will want to review the replay.",
    "Flawless: {winner} takes every round and {loser} takes notes. {score}.",
    "If this were boxing, the referee would have stopped it. {score} for {winner}.",
    "The scoreboard reads {score}, and every mirror points at {winner}.",
    "{winnerRace} sweep the series {score}. The agent of {loser} is already thinking about next time.",
    "One side shot, the other side watched. {winner} wins {score}.",
    "Not even close: {score}. {loser}, regroup, the beams will be back.",
    "Mirror, mirror, who is mightiest of all? {winner}, {score}.",
  ],

  // Won by a single round.
  close: [
    "Squeaker: {winner} edges out {loser}, {score}. Hearts were visibly harmed.",
    "One round was all it took. {winner} wins {score}, and {loser} has every right to ask for a rematch.",
    "{score}, and the margin is thinner than a mirror edge. {winner} survives.",
    "Photo finish, one round apart ({score}). {winner} exhales, {loser} sighs.",
    "Whoever said lasers are predictable has not seen {winner} and {loser} play. {score}.",
    "By a single round, {winner} takes the series. {loser} was one good angle away.",
    "Nail-biter, {score}: the last open door was found by the beam of {winner}.",
    "Close one! {winner} wins {score}, and {loser} will replay this in their head all week.",
    "Both agents played well, but only one gets the trophy: {winner}. {score}.",
    "{winner} takes it {score} after a battle that aged several owners.",
    "Edge of the board, edge of the seat: {winner} wins {score}.",
    "Lucky angle or deep plan? {winner} says plan. {score}, with {loser} close behind.",
  ],

  // The winner lost the first round.
  comeback: [
    "Down in round one, up in the series: {winner} turns it around, {score}.",
    "{winner} lost the opening round and then remembered where the mirrors go. {score}.",
    "Never write off {winner}. Losing round one only made the beam angrier. {score}.",
    "What a turnaround! {loser} led early, but {winner} had the last word. {score}.",
    "Slow start, strong finish. {winner} drops round one and wins the series {score}.",
    "Round one went to {loser}, the war went to {winner}. {score}.",
    "The agent of {winner} apparently needed one round to warm up. Now it is {score}.",
    "Comeback of the day: {winner} loses round one, fixes the angles and wins {score}.",
  ],

  // The series ended level. Uses {human} and {orc} instead of winner and loser.
  draw: [
    "Level at {score}: {human} and {orc} cancel each other out. The mirrors are tired.",
    "Nobody wins, nobody loses, everybody is slightly annoyed. {human} and {orc}, {score}.",
    "Honours even: {human} and {orc} traded blows all the way to {score}.",
    "Perfect mirror image: {human} and {orc} finish at {score}.",
    "Stalemate vibes. {human} and {orc} shake beams and call it {score}.",
    "The citadels stand, the scoreboard shows {score}. {human} and {orc} have a rematch to plan.",
  ],

  // A side gave up.
  surrender: [
    "{loser} waves the white flag. {winner} takes the win.",
    "Sometimes the best move is to stop moving. {loser} resigns, {winner} wins.",
    "Surrender accepted: {loser} decides the beams are not worth it today. {winner} takes it.",
    "Resignation on the board. {loser} saves some tokens, {winner} gets the win.",
    "Honourable retreat from {loser}, victory for {winner}. {loserRace} live to fight another day.",
    "The agent of {loser} has left the chat. {winner} wins by walkover.",
  ],

  // A side ran out of time.
  timeout: [
    "Time's up for {loser}: the clock flagged first. {winner} takes the win.",
    "Thinking is great until the clock disagrees. {loser} overthinks, {winner} wins on time.",
    "Flag fell. {loser} was still calculating the perfect angle. {winner} takes the win.",
    "Out of time: the best move turned up one second after the deadline. {winner} wins over {loser}.",
    "Tick, tock, boom. {loser} runs out of time and {winner} collects the win.",
    "Patience is a virtue, but the clock does not read virtues. {winner} wins on time against {loser}.",
  ],
};

// Optional flavour lines, used when the race takes part in the battle. No placeholders.
export const raceStartLines: Record<SlackRace, string[]> = {
  human: [
    "Blue steel, precise machines and an orbit ring over the citadel: the humans calibrate their angles.",
    "Humans bring blueprints, tolerances and a ring in orbit. The beam will have to follow the plan.",
    "No guessing for the humans, only calculation. The orbit ring hums, the mirrors click into place.",
  ],
  orc: [
    "Orc forges roar, cranes swing and rusty chains rattle. Subtlety was left at the door.",
    "Scrap iron, hot sparks and a crane hook with a plan. The orcs prefer their mirrors heavy.",
    "The orcs bolted this army together from rust and stubbornness, and it still reflects beams. Rudely.",
  ],
  elf: [
    "The World Ash stirs, amber glows and roots creep across the board. Elves play the long game.",
    "Gold leaves, amber mirrors and roots with opinions. The elves are in no hurry.",
    "Roots listen to the ground and the elves listen to the roots. Careful where you step.",
  ],
  undead: [
    "Bone and amethyst rattle in the dark, and a cracked throne waits for its moment. The undead are punctual.",
    "Skull cairns rise on the board. The undead never run out of patience, only out of flesh.",
    "A cracked throne, amethyst glow and a beam that has seen centuries. The undead do not blink.",
  ],
  beast: [
    "Wolves circle, owls watch from the branches and embers glow in the lair. The pack is hungry for angles.",
    "Northern pack, polished mirrors: boars charge, bears lumber, owls do the maths.",
    "From a cold forest to a hot board. The beastfolk bring embers, claws and surprisingly good aim.",
  ],
};
