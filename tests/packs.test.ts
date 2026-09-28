/**
 * Packs: reading the size off a till name, and printing it back.
 *
 * Every case here is a real name from a shop's catalogue, and each one
 * was, before this parser, a wrong price on the shelf: a pack of four
 * read as one roll, six litres read as one, thirty eggs read as one, a
 * kilogram of tomatoes read as a tomato.
 */
import { describe, it, expect } from 'vitest'
import { splitTillName } from '../lib/ingest/till-names'
import { packOf, packLabel, displayName, packKey, parsePackKey, packProductId, splitPackProductId, roundQty } from '../lib/packs'

const split = (raw: string) => splitTillName(raw)

describe('splitTillName', () => {
  it('reads the size at the end, and names the product exactly as before', () => {
    expect(split('RED SEAL ROLLER MEAL 10KG')).toEqual({ name: 'RED SEAL ROLLER MEAL', unit: 'kg', quantity: 10 })
    expect(split('LIFE FULL CREAM UHT MILK 250ML')).toEqual({ name: 'LIFE FULL CREAM UHT MILK', unit: 'ml', quantity: 250 })
    expect(split('SNOWFLAKE EASYMIX CHOC MUFFIN 1 KG')).toEqual({ name: 'SNOWFLAKE EASYMIX CHOC MUFFIN', unit: 'kg', quantity: 1 })
    expect(split('ROIL COOKING OIL 2LT').unit).toBe('l')
    expect(split('JOKO TEA LEAVES 250GR')).toEqual({ name: 'JOKO TEA LEAVES', unit: 'g', quantity: 250 })
    expect(split('SUNLIGHT WASHING POWDER LAVENDER 2K')).toEqual({ name: 'SUNLIGHT WASHING POWDER LAVENDER', unit: 'kg', quantity: 2 })
  })

  it('keeps the words that end in x', () => {
    expect(split('CASCADE BAOBAB DAIRY FRUIT MIX 1L').name).toBe('CASCADE BAOBAB DAIRY FRUIT MIX')
    expect(split('BOOM PASTE BOX 200G').name).toBe('BOOM PASTE BOX')
    expect(split('JABU BEEWAX 125ML').name).toBe('JABU BEEWAX')
  })

  it('counts packs of things instead of reading one', () => {
    expect(split('PETALS DAISY TOILET TISSUE 4s')).toEqual({ name: 'PETALS DAISY TOILET TISSUE', unit: 'each', quantity: 4 })
    expect(split("REMINGTON GOLD SPECIAL MENTHOL 20'S").quantity).toBe(20)
    expect(split('PROTON PLAIN BUNS 4 PACK')).toEqual({ name: 'PROTON PLAIN BUNS', unit: 'each', quantity: 4 })
    expect(split('FARAI BABY DIAPERS MEDIUM 20pc').quantity).toBe(20)
    expect(split('HUGGIES GOLD JUMBO SIZE 3 1X76')).toEqual({ name: 'HUGGIES GOLD JUMBO SIZE 3', unit: 'each', quantity: 76 })
  })

  it('reads eggs by the dozen and by the tray', () => {
    expect(split('IRVINES STD EGGS 2.5 DOZEN')).toEqual({ name: 'IRVINES STD EGGS', unit: 'each', quantity: 30 })
    expect(split('IRVINES STD EGGS DOZEN').quantity).toBe(12)
    expect(split('FESTIVE EGGS 1/2 DZ').quantity).toBe(6)
    expect(split('IRVINES EGGS LARGE DOZENS').quantity).toBe(12)
    expect(split('GREENS STD EGGS 1X30s')).toEqual({ name: 'GREENS STD EGGS', unit: 'each', quantity: 30 })
  })

  it('reads a multipack as the whole pack, and keeps its count in the name', () => {
    expect(split('REVIVE TROPICAL JUICE 6X1L')).toEqual({ name: 'REVIVE TROPICAL JUICE 6X', unit: 'l', quantity: 6 })
    expect(split('AMAZON MOOBA DAIRY CANDY 24*125G')).toEqual({ name: 'AMAZON MOOBA DAIRY CANDY 24X', unit: 'g', quantity: 3000 })
    expect(split('CAMPAGNA PENNE RIGATI 500GX24')).toEqual({ name: 'CAMPAGNA PENNE RIGATI 24X', unit: 'g', quantity: 12000 })
    expect(split('TM PNP UHT MILK FULL CREAM 1L 6S')).toEqual({ name: 'TM PNP UHT MILK FULL CREAM 6X', unit: 'l', quantity: 6 })
    expect(split('PAN PAN WIPES 24X80s')).toEqual({ name: 'PAN PAN WIPES 24X', unit: 'each', quantity: 1920 })
  })

  it('drops the shop\'s "one of" bookkeeping', () => {
    expect(split('GOLD P BOILED RICE 1X2KG')).toEqual({ name: 'GOLD P BOILED RICE', unit: 'kg', quantity: 2 })
    expect(split('GREENS WHT BREAD 1X1')).toEqual({ name: 'GREENS WHT BREAD', unit: 'each', quantity: 1 })
    expect(split('CHIBUKU 1X1.25L')).toEqual({ name: 'CHIBUKU', unit: 'l', quantity: 1.25 })
  })

  it('reads things sold by weight as a kilogram', () => {
    expect(split('TOMATOES /KG')).toEqual({ name: 'TOMATOES', unit: 'kg', quantity: 1 })
    expect(split('CARROTS P/KG')).toEqual({ name: 'CARROTS', unit: 'kg', quantity: 1 })
    expect(split('TM PNP MIXED VEGGIES KG')).toEqual({ name: 'TM PNP MIXED VEGGIES', unit: 'kg', quantity: 1 })
    expect(split('CHEESEMAN CHEDDAR BULK PER KG')).toEqual({ name: 'CHEESEMAN CHEDDAR BULK', unit: 'kg', quantity: 1 })
  })

  it('finds one size in the middle of a name, and leaves two alone', () => {
    expect(split('DENDAIRY BUTTER 250G SALTED')).toEqual({ name: 'DENDAIRY BUTTER SALTED', unit: 'g', quantity: 250 })
    expect(split('PEPSI MAX 2L SOFT DRINK')).toEqual({ name: 'PEPSI MAX SOFT DRINK', unit: 'l', quantity: 2 })
    expect(split('ALPEN 500G MUESLI 1KG BOX').unit).toBe('each')
  })

  it('decodes the entities one shop sends', () => {
    expect(split('C&amp;B MAYONNAISE 1X750G').name).toBe('C&B MAYONNAISE')
    expect(split('MONTY&#8217;S B/BEANS IN TOM 410G').name).toBe('MONTY’S B/BEANS IN TOM')
  })

  it('leaves a name with no size as one of it', () => {
    expect(split('CABBAGE EACH LARGE')).toEqual({ name: 'CABBAGE EACH LARGE', unit: 'each', quantity: 1 })
  })
})

describe('packs', () => {
  it('keys a pack by its size in the base unit', () => {
    expect(packKey(2, 'kg')).toBe('2kg')
    expect(packKey(0.375, 'l')).toBe('0.375l')
    expect(packKey(10, 'count')).toBe('10ct')
    expect(packKey(2.85 / 1.425, 'kg')).toBe('2kg')
    expect(parsePackKey('0.375l')).toEqual({ qty: 0.375, unit: 'l' })
    expect(parsePackKey('10ct')).toEqual({ qty: 10, unit: 'count' })
    expect(roundQty(0.33000000001)).toBe(0.33)
  })

  it('prints a pack the way a shelf label does', () => {
    expect(packLabel(2, 'kg')).toBe('2 kg')
    expect(packLabel(0.5, 'kg')).toBe('500 g')
    expect(packLabel(0.375, 'l')).toBe('375 ml')
    expect(packLabel(2, 'l')).toBe('2 L')
    expect(packLabel(1, 'count')).toBe('')
    expect(packLabel(4, 'count')).toBe('pack of 4')
    expect(packLabel(30, 'count', { name: 'GREENS STD EGGS' })).toBe('30 eggs')
    expect(packLabel(6, 'l', { name: 'REVIVE TROPICAL JUICE 6X' })).toBe('6 × 1 L')
    expect(packLabel(1920, 'count', { name: 'PAN PAN WIPES 24X' })).toBe('24 packs of 80')
  })

  it('keeps a market\'s own word for its measure', () => {
    expect(packLabel(10, 'kg', { rawUnit: 'pocket' })).toBe('pocket, 10 kg')
    expect(packLabel(1, 'count', { rawUnit: 'head' })).toBe('head')
    expect(packLabel(2, 'kg', { rawUnit: '2kg' })).toBe('2 kg')
    expect(packLabel(30, 'count', { rawUnit: '30/crate' })).toBe('30/crate')
  })

  it('names a product in one pack, and reads the name back', () => {
    const id = packProductId('hulletts-brown-sugar', packOf(2, 'kg').key)
    expect(id).toBe('hulletts-brown-sugar@2kg')
    expect(splitPackProductId(id)).toEqual({ itemId: 'hulletts-brown-sugar', key: '2kg' })
    expect(splitPackProductId('hulletts-brown-sugar')).toEqual({ itemId: 'hulletts-brown-sugar', key: null })
  })

  it('prints a till name without the shop\'s bookkeeping', () => {
    expect(displayName('GREENS WHT BREAD 1X1')).toBe('GREENS WHT BREAD')
    expect(displayName('ALPHA ROLLER MEAL 1X')).toBe('ALPHA ROLLER MEAL')
    expect(displayName('REVIVE TROPICAL JUICE 6X')).toBe('REVIVE TROPICAL JUICE')
    expect(displayName('TOMATOES /KG')).toBe('TOMATOES')
    expect(displayName('MONTY&#8217;S B/BEANS')).toBe('MONTY’S B/BEANS')
  })
})
