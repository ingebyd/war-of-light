import type { Turn } from '../../src/match'
import type { Race } from './warriors'
import { armyTypes, type ArmyRace } from '../../src/armyRaces.ts'

// Agents may send a remark in both site languages. Older replays and single-language agents keep a plain string.
export type Remark = string | { en: string; ru: string }
const voiceOf = (race: Race) => armyTypes.find((type) => type === race) ?? 'human'
const language = (locale: string) => (locale === 'ru' ? 'ru' : 'en')

export function bilingual(en?: string, ru?: string): Remark | null {
  // Some agents glue both lines into one field: "Me stomp. Graah! / Моя топать. Гр!"
  const inEn = split(en),
    inRu = split(ru)
  const first = inEn?.en || en?.trim() || inRu?.en,
    second = inRu?.ru || ru?.trim() || inEn?.ru
  return first && second ? { en: first, ru: second } : first || second || null
}
const cyrillic = /\p{Script=Cyrillic}/u
// One English and one Russian line joined by a slash or a bar, in either order.
function split(text?: string) {
  const parts = text?.trim().match(/^(.+?)\s+[/|]\s+(.+)$/su)
  if (!parts) return
  const [, a, b] = parts.map((part) => part.trim())
  if (!cyrillic.test(a) && cyrillic.test(b)) return { en: a, ru: b }
  if (cyrillic.test(a) && !cyrillic.test(b)) return { en: b, ru: a }
}
export function spoken(remark: Remark | null | undefined, locale: string) {
  if (remark && typeof remark === 'object') return remark[language(locale)]
  // Battles recorded before the split still hold glued lines.
  return (remark && split(remark)?.[language(locale)]) || remark
}

// Consecutive turns take consecutive lines, so two armies of one race never echo each other.
const demoLines: Record<ArmyRace, { en: string; ru: string }[]> = {
  beast: [
    { en: 'The forest has gone quiet.', ru: 'Лес затих.' },
    { en: 'I smell iron on the wind.', ru: 'Ветер принёс запах железа.' },
    { en: 'You left a trail.', ru: 'Ты оставил след.' },
    { en: 'My pack is already behind you.', ru: 'Моя стая уже у тебя за спиной.' },
    { en: 'I hear your heart.', ru: 'Я слышу твоё сердце.' },
    { en: 'Who hunts whom now?', ru: 'Кто теперь на кого охотится?' },
  ],
  undead: [
    { en: 'I remember this hill. They buried me here.', ru: 'Помню этот холм. Меня тут хоронили.' },
    { en: 'Your heart is beating. How vulgar.', ru: 'У тебя бьётся сердце. Какая пошлость.' },
    { en: 'I can wait. Can you?', ru: 'Я могу подождать. А ты?' },
    {
      en: 'Kings rotted. I remain. You will rot by morning.',
      ru: 'Короли сгнили, а я стою. Ты сгниёшь к утру.',
    },
    { en: 'How do you spell your name? For the stone.', ru: 'Как пишется твоё имя? Это для плиты.' },
    { en: 'Kneel now, and serve me forever.', ru: 'Преклони колени и служи мне вечно.' },
  ],
  human: [
    { en: 'Morning. Cold enough for you?', ru: 'Доброе утро. Не замёрзли там?' },
    { en: 'Mirrors up, lads. Here they come.', ru: 'Зеркала к бою, ребята. Идут.' },
    { en: 'We held this pass yesterday. We can hold it today.', ru: 'Вчера выстояли и сегодня выстоим.' },
    { en: 'Easy now. Wait for a clear shot.', ru: 'Спокойно. Ждём верного выстрела.' },
    { en: 'Laugh all you like. We are not moving.', ru: 'Смейтесь сколько влезет. Мы не уйдём.' },
    { en: 'The shield held! Good work, everyone!', ru: 'Щит выдержал! Молодцы, ребята!' },
  ],
  orc: [
    { en: 'Grraah! Me wake up angry!', ru: 'Грраа! Моя проснуться злой!' },
    { en: 'Me see many shiny! Me smash all shiny!', ru: 'Моя видеть много блестяшка! Моя всё ломать!' },
    { en: 'You small! Me big! Easy fight!', ru: 'Твоя мелкий! Моя большой! Лёгкий драка!' },
    { en: 'Boom-stick hungry! Boom-stick want big house!', ru: 'Бум-палка голодный! Хотеть большой дом!' },
    { en: 'Why you talk? Talk is for lunch! Fight!', ru: 'Зачем болтать? Болтать за обед! Драться!' },
    { en: 'Graah! Stupid plank eat my boom!', ru: 'Граах! Глупый доска съесть мой бум!' },
  ],
  elf: [
    { en: 'You came. How brave, and how unnecessary.', ru: 'Вы пришли. Как смело и как напрасно.' },
    { en: 'Do try to make this worth my afternoon.', ru: 'Постарайтесь хотя бы не наскучить мне.' },
    { en: 'I have seen saplings hold a better line.', ru: 'Молодая поросль держит строй лучше вас.' },
    {
      en: 'We mastered light before your kind mastered doors.',
      ru: 'Мы покорили свет раньше, чем вы придумали двери.',
    },
    { en: 'Speak slower. I am trying to pity you.', ru: 'Говорите медленнее. Я пытаюсь вас жалеть.' },
    { en: 'My shield is older than your kingdom.', ru: 'Мой щит старше вашего королевства.' },
  ],
}

const taunts = {
  beast: {
    exit: [
      { en: 'The trail goes cold.', ru: 'След остыл.' },
      { en: 'The wind turned.', ru: 'Ветер переменился.' },
      { en: 'Run. I know the way.', ru: 'Беги. Я знаю короткую тропу.' },
    ],
    block: [
      { en: 'Thick hide.', ru: 'Толстая шкура.' },
      { en: 'We will circle round.', ru: 'Обойдём сбоку.' },
      { en: 'My claws left a mark.', ru: 'Остались следы когтей.' },
    ],
    loop: [
      { en: 'Back to the same tracks.', ru: 'Опять вышли на свой след.' },
      { en: 'A clever snare.', ru: 'Ловкая петля.' },
      { en: 'The pack circles.', ru: 'Стая кружит.' },
    ],
    hit: [
      { en: 'First bite.', ru: 'Попался на клык.' },
      { en: 'I caught your scent.', ru: 'Взял след.' },
      { en: 'The hunt is on.', ru: 'Охота началась.' },
    ],
    friendly: [
      { en: 'One less voice tonight.', ru: 'Сегодня в стае на один голос меньше.' },
      { en: 'We bit our own.', ru: 'Задели своего.' },
      { en: 'A bitter catch.', ru: 'Горькая добыча.' },
    ],
    victory: [
      { en: 'Your den lies empty.', ru: 'Твоё логово опустело.' },
      { en: 'The forest is ours.', ru: 'Лес наш.' },
      { en: 'The hunt is over.', ru: 'Охота окончена.' },
    ],
  },
  undead: {
    exit: [
      { en: 'Another star goes out.', ru: 'Ещё одна звезда погасла.' },
      { en: 'The dead are patient.', ru: 'Мёртвые умеют ждать.' },
      { en: 'A miss? I have eternity to aim.', ru: 'Промах? У меня вечность, чтобы прицелиться.' },
      { en: 'Run, mortal. It only delays you.', ru: 'Беги, смертный. Это лишь отсрочка.' },
    ],
    block: [
      { en: 'Good lid. Keep it.', ru: 'Хорошая крышка. Пригодится.' },
      { en: 'Hide, mortal. Your shield will outlast you.', ru: 'Прячься, смертный. Щит тебя переживёт.' },
      { en: 'A fine headstone.', ru: 'Славное надгробие.' },
      { en: 'Shields rust. I do not.', ru: 'Щиты ржавеют. Я нет.' },
    ],
    loop: [
      { en: 'My old friend, eternity.', ru: 'Здравствуй, вечность.' },
      { en: 'Round and round, like your short little lives.', ru: 'По кругу, как ваши короткие жизни.' },
      { en: 'Even light comes back.', ru: 'Даже свет возвращается.' },
      { en: 'The light circles like a vulture. It knows.', ru: 'Свет кружит, как стервятник. Он чует.' },
    ],
    hit: [
      { en: 'Our ranks grow.', ru: 'Наш полк прибыл.' },
      { en: 'One heart fewer. What lovely silence.', ru: 'Одним сердцем меньше. Какая тишина.' },
      { en: 'Leave the bones.', ru: 'Кости оставь мне.' },
      { en: 'The living break so easily.', ru: 'Живое так легко ломается.' },
    ],
    friendly: [
      { en: 'See you at dusk.', ru: 'До встречи на закате.' },
      { en: 'My dead do not mind. They will rise.', ru: 'Мёртвым не обидно. Они восстанут.' },
      { en: 'He knows the way back.', ru: 'Он знает дорогу обратно.' },
      { en: 'Even my fallen outrank the living.', ru: 'Даже мои павшие выше живых.' },
    ],
    victory: [
      { en: 'At last, silence.', ru: 'Наконец-то тишина.' },
      { en: 'The living end. The deathless remain.', ru: 'Живые кончаются. Бессмертные остаются.' },
      { en: 'Welcome to the ranks.', ru: 'Добро пожаловать в наши ряды.' },
      { en: 'Your citadel joins the eternal. Kneel.', ru: 'Твоя цитадель стала вечной. На колени.' },
    ],
  },
  human: {
    exit: [
      { en: 'Missed. Adjust and try again.', ru: 'Мимо. Поправить прицел и ещё раз.' },
      { en: 'Wide! Come on, lads, focus.', ru: 'В молоко! Соберитесь, ребята.' },
      { en: 'Nothing there. Next one counts.', ru: 'Пусто. Следующий точно наш.' },
    ],
    block: [
      { en: 'Blocked. That is a solid shield.', ru: 'Не пробили. Крепкий щит.' },
      { en: 'No good. We need another angle.', ru: 'Не берёт. Зайдём с другой стороны.' },
      { en: 'It held. Try the flank.', ru: 'Выдержал. Пробуем с фланга.' },
    ],
    loop: [
      { en: 'It is just going round and round.', ru: 'Так и ходит по кругу.' },
      { en: 'Well, that is no use to anyone.', ru: 'М-да, толку никакого.' },
      { en: 'Who set up these mirrors?', ru: 'Кто так зеркала поставил?' },
    ],
    hit: [
      { en: 'Got one! Nice shooting!', ru: 'Есть! Отличный выстрел!' },
      { en: 'Direct hit! Keep it up!', ru: 'Прямое попадание! Так держать!' },
      { en: 'That will leave a gap.', ru: 'Вот и брешь в их строю.' },
    ],
    friendly: [
      { en: 'Hold fire! That was ours!', ru: 'Стой! Это же наши!' },
      { en: 'Damn. Sorry, lads.', ru: 'Чёрт. Простите, ребята.' },
      { en: 'Wrong way! Turn it around!', ru: 'Не туда! Разворачивай!' },
    ],
    victory: [
      { en: 'The citadel is down! We did it!', ru: 'Цитадель пала! Мы справились!' },
      { en: 'It is over. Let’s go home, lads.', ru: 'Всё, ребята. Идём домой.' },
    ],
  },
  orc: {
    exit: [
      { en: 'Graah! Boom-stick miss! Stupid stick!', ru: 'Граах! Бум-палка мимо! Глупый палка!' },
      { en: 'Me scare the snow! Snow run away!', ru: 'Моя пугать снег! Снег убегать!' },
      { en: 'Where boom go? Come back, boom!', ru: 'Куда бум уйти? Бум, вернись!' },
    ],
    block: [
      { en: 'Grr! Plank eat my boom!', ru: 'Грр! Доска съесть мой бум!' },
      { en: 'No hide! Come out, get smashed!', ru: 'Не прятаться! Вылезать, моя бить!' },
      { en: 'Plank strong. Me stronger! Grraah!', ru: 'Доска крепкий. Моя крепче! Грраа!' },
    ],
    loop: [
      { en: 'Boom go round! Me head hurt!', ru: 'Бум ходить кругом! Башка болеть!' },
      { en: 'Hur hur! Light chase own tail!', ru: 'Гы-гы! Свет ловить свой хвост!' },
      { en: 'Round and round! Me feel sick!', ru: 'Круг, круг, круг! Моя тошнить!' },
    ],
    hit: [
      { en: 'Me smash your shiny! Boom! Gahaha!', ru: 'Моя расколотить твой добро! Бум! Гы-гы!' },
      { en: 'Krak! It go crunch! Me like crunch!', ru: 'Хрясь! Оно хрусть! Моя любить хрусть!' },
      { en: 'Grraah! One less! Bring more!', ru: 'Грраа! Один меньше! Давай ещё!' },
    ],
    friendly: [
      { en: 'Oops. Was mine. Still good boom!', ru: 'Ой. Это мой. Всё равно хороший бум!' },
      { en: 'Who put that there?! Graah!', ru: 'Кто это тут ставить?! Граах!' },
      { en: 'Me smash everybody! Even me!', ru: 'Моя бить всех! Даже моя!' },
    ],
    victory: [
      { en: 'BOOM! Big house fall down! GRAAAH!', ru: 'БУМ! Большой дом падать! ГРАААХ!' },
      { en: 'Me boss now! Orcs strongest! Gahaha!', ru: 'Моя главный! Орки самый сильный! Гы-гы!' },
    ],
  },
  elf: {
    exit: [
      { en: 'A warning. You may thank me.', ru: 'Это предупреждение. Можете благодарить.' },
      { en: 'I was merely admiring the light.', ru: 'Я всего лишь любуюсь светом.' },
      {
        en: 'Patience. I have centuries. You do not.',
        ru: 'Терпение. У меня впереди века. У вас нет.',
      },
    ],
    block: [
      { en: 'You hide well. Most prey does.', ru: 'Вы хорошо прячетесь. Как и всякая добыча.' },
      {
        en: 'How quaint. It has learned to use a shield.',
        ru: 'Как мило. Они научились держать щит.',
      },
      { en: 'Cower, then. It suits you.', ru: 'Что ж, прячьтесь. Вам это к лицу.' },
    ],
    loop: [
      { en: 'Beautiful, is it not? You would not understand.', ru: 'Красиво, не правда ли? Вам не понять.' },
      { en: 'Even my idle light outshines you.', ru: 'Даже мой праздный луч ярче вас.' },
      { en: 'A dance of light. Wasted on you.', ru: 'Танец света. Жаль, зрители не те.' },
    ],
    hit: [
      { en: 'Was that important? It looked cheap.', ru: 'Это было важно? Выглядело дёшево.' },
      { en: 'Do sweep that up.', ru: 'Будьте любезны, подметите.' },
      { en: 'Such crude work. I improved it.', ru: 'Какая грубая работа. Теперь гораздо лучше.' },
    ],
    friendly: [
      { en: 'I never liked that one.', ru: 'Оно мне никогда не нравилось.' },
      { en: 'A sacrifice. You would not grasp it.', ru: 'Это жертва. Вам не постичь.' },
      { en: 'Now we are nearly even. Nearly.', ru: 'Теперь мы почти равны. Почти.' },
    ],
    victory: [
      { en: 'Your citadel fell. I had barely begun.', ru: 'Ваша цитадель пала. А ведь это была разминка.' },
      { en: 'It is done. Kneel, or simply leave.', ru: 'Кончено. Преклоните колени или просто уйдите.' },
    ],
  },
} satisfies Record<ArmyRace, Record<string, { en: string; ru: string }[]>>

export function demoRemark(index: number, race: Race, locale: string) {
  return demoLines[voiceOf(race)][index][language(locale)]
}
export function botRemark({ side, shot }: Turn, index: number, race: Race = side, locale = 'en') {
  const enemy = side === 'human' ? 'orc' : 'human'
  const outcome =
    shot.end === 'none'
      ? 'block'
      : shot.end !== 'hit'
        ? shot.end
        : shot.target?.startsWith(side)
          ? 'friendly'
          : shot.target === enemy + '1'
            ? 'victory'
            : 'hit'
  const lines = taunts[voiceOf(race)][outcome]
  // Each side moves every other turn, so count its own turns to reach every line. The orc seat starts two lines
  // further on: with three or more lines two armies of one race never say the same thing back to back.
  const own = Math.floor(index / 2) + (side === 'orc' ? 2 : 0)
  return lines[own % lines.length][language(locale)]
}
