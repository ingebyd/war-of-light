import { randomInt } from 'node:crypto'

// Any pair fits the 24-character limit for public names, including a number.
export const adjectives =
  'Amber Ancient Arcane Ashen Azure Blazing Bold Brave Bright Bronze Calm Clever Cobalt Copper Crimson Crystal Cunning Daring Dawnlit Distant Dusky Eager Electric Emerald Endless Fearless Fierce Frozen Gentle Gilded Glowing Golden Grand Green Hidden Hollow Icy Iron Ivory Jade Keen Lone Lucky Lunar Merry Midnight Mighty Misty Molten Mystic Nightly Nimble Noble Opal Patient Polar Proud Quiet Radiant Restless Roaming Royal Ruby Rustic Sable Scarlet Secret Shining Silent Silver Sly Solar Steady Stormy Sunlit Swift Twilight Velvet Verdant Vivid Wandering Wild Winter Wise Witty'.split(
    ' ',
  )
export const nouns =
  'Anvil Archer Aurora Badger Bastion Beacon Blade Bloom Boulder Breeze Captain Cipher Citadel Comet Compass Coyote Crane Crown Dagger Dragon Druid Dwarf Eagle Echo Elf Ember Falcon Fang Flame Forge Fox Garnet Giant Glacier Glider Goblin Griffin Guardian Hammer Harbor Hawk Herald Hunter Jaguar Keeper Knight Lantern Lark Lion Lynx Mage Mantis Maple Marshal Meadow Mirror Moon Nomad Oracle Orc Osprey Otter Owl Panther Phoenix Pilgrim Pioneer Prism Ranger Raven Ridge River Rook Rune Sage Scout Sentinel Shadow Shield Smith Sparrow Spark Spear Sphinx Spire Star Storm Thistle Thorn Tiger Titan Tower Troll Viper Voyager Warden Warrior Whisper Willow Wizard Wolf'.split(
    ' ',
  )
const generated = new RegExp(`^(?:${adjectives.join('|')})(?:${nouns.join('|')})\\d{0,4}$`)
export const isNickname = (name: string) => generated.test(name)
const pick = (words: string[]) => words[randomInt(words.length)]

// `taken` tells whether the name is in use. Numbers appear only after several collisions.
export function nickname(taken: (name: string) => boolean = () => false) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const name =
      pick(adjectives) + pick(nouns) + (attempt < 6 ? '' : randomInt(2, attempt < 30 ? 100 : 10000))
    if (!taken(name)) return name
  }
  throw new Error('No free nickname')
}
