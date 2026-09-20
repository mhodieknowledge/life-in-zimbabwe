/**
 * What to ask SPAR for, per picture.
 *
 * The catalogue names products the way a till does — brand first, size
 * last, all capitals — so a search for "mealie meal" finds nothing while
 * "roller meal" finds the shelf. Each picture therefore carries its own
 * shop-floor search terms, tried in order, plus a veto for the near-misses
 * a plain keyword search drags in: "milk" matches milk chocolate, "soap"
 * matches dishwashing liquid, "beans" matches coffee beans.
 */
import type { ProductKey } from './product-images'

export type SparQuery = {
  /** Shop-floor search terms, most specific first. */
  q: string[]
  /** A candidate must match this to be accepted. */
  must?: RegExp
  /** A candidate matching this is rejected however well it scores. */
  not?: RegExp
}

export const SPAR_QUERIES: Partial<Record<ProductKey, SparQuery>> = {
  'maize-meal': { q: ['roller meal', 'mealie meal', 'super refined meal'], not: /oat|porridge mix|instant/i },
  bread: { q: ['bread white', 'bread loaf', 'brown bread'], not: /crumb|spread|board|flour/i },
  rice: { q: ['white rice', 'long grain rice'], not: /cake|krispie|pudding|noodle/i },
  flour: { q: ['cake flour', 'self raising flour'], not: /bread mix|custard/i },
  sugar: { q: ['white sugar', 'brown sugar'], not: /free|icing|beans|snap|candy|sweet/i },
  salt: { q: ['table salt', 'iodated salt'], not: /vinegar|crisps|nuts|stick/i },
  pasta: { q: ['macaroni', 'spaghetti'], not: /cheese sauce|tinned|canned/i },
  cereal: { q: ['corn flakes', 'instant oats'], not: /bar\b|biscuit/i },
  'dried-beans': { q: ['sugar beans', 'dried beans'], not: /coffee|baked|tinned|canned|jelly/i },

  chicken: { q: ['chicken mixed portions', 'whole chicken', 'chicken braai pack'], not: /soup|stock|spice|flavour|noodle|pet|dog|cat/i },
  beef: { q: ['stewing beef', 'lean mince', 'topside mince'], not: /stock|cube|flavour|soup|dog|cat|samoosa|usavi|karinga|garlic|ginger/i },
  offal: { q: ['chicken matumbu', 'irvines liver', 'chicken gizzards'], not: /dog|cat|pet|catmor|bobtail|woof|jelly|adult|adt/i },
  sausage: { q: ['boerewors', 'pork sausage', 'polony'], not: /roll\b|dog|spice/i },
  'dried-fish': { q: ['kapenta', 'matemba', 'dried fish'], not: /cat|dog/i },
  'tinned-food': { q: ['baked beans tin', 'pilchards in tomato sauce'], not: /dog|cat|pet/i },

  milk: { q: ['full cream milk', 'steri milk'], not: /chocolate|choc\b|biscuit|bar\b|tart|shake|soap|bath|powder|toothbrush|teeth/i },
  eggs: { q: ['loose eggs', 'eggs'], not: /chocolate|easter|noodle|custard|mineggs|smarties/i },
  margarine: { q: ['margarine', 'brick margarine'], not: /peanut|popcorn/i },

  tomato: { q: ['tomatoes loose', 'tomatoes'], not: /sauce|paste|puree|passata|soup|tinned|canned|flavour|pilchard|combo/i },
  onion: { q: ['onions loose', 'onions'], not: /soup|flavour|crisps|rings|powder|gravy|pickle|balsamic|knorr|bisto|lays|chipsy/i },
  potato: { q: ['potatoes loose', 'potatoes'], not: /crisps|chips|flavour|salad|frozen|powder/i },
  cabbage: { q: ['cabbage'], not: /salad|coleslaw|flavour/i },
  carrot: { q: ['carrots'], not: /cake|juice|flavour|frozen/i },
  'leafy-greens': { q: ['spinach bunch', 'spinach'], not: /frozen|creamed|flavour|seed/i },
  apple: { q: ['apples kg', 'apples'], not: /juice|sauce|pie|flavour|cider|vinegar|farmers/i },
  banana: { q: ['bananas'], not: /flavour|bread|chips|milkshake|purity|yoghurt/i },
  citrus: { q: ['oranges loose', 'oranges'], not: /juice|squash|flavour|cordial|soap|crush/i },
  /* No fresh peppers or chillies in the catalogue — only spice jars and
     sauces, which are not what the picture is for. This one stays drawn. */
  garlic: { q: ['crushed garlic', 'garlic'], not: /bread|powder|salt|sauce|flavour|olive|herb|flake|harvest|chunky|ginger/i },
  avocado: { q: ['avocado'], not: /oil|flavour/i },
  pumpkin: { q: ['butternut', 'pumpkin'], not: /seed|soup|flavour|frozen|instant/i },
  cucumber: { q: ['english cucumbers', 'cucumber'], not: /flavour|pickle|lotion|deo|dove|tea|spray/i },
  peas: { q: ['shelled peas', 'peas'], not: /soup|split|flavour|tinned|canned/i },
  mushroom: { q: ['oyster mushroom', 'mushroom'], not: /soup|sauce|flavour|tinned|knorr|imana/i },
  berries: { q: ['strawberries', 'grapes'], not: /jam|flavour|yoghurt|juice|jelly|sweet|vinegar|royal|ceres|victoria/i },

  'cooking-oil': { q: ['cooking oil', 'sunflower oil'], not: /engine|hair|body|baby|essential|olive/i },
  'peanut-butter': { q: ['peanut butter'], not: /biscuit|chocolate|cup/i },
  jam: { q: ['mixed fruit jam', 'strawberry jam'], not: /biscuit|swiss roll|tart/i },
  mayonnaise: { q: ['mayonnaise'], not: /crisps|flavour/i },

  tea: { q: ['tanganda tea', 'tea bags'], not: /towel|pot|spoon|tree|biscuit/i },
  juice: { q: ['mazoe orange crush', 'orange juice'], not: /flavour|sweet|ice lolly/i },

  'washing-powder': { q: ['washing powder', 'laundry powder'], not: /dish|bar\b|baby powder/i },
  bleach: { q: ['jik bleach', 'thick bleach'], not: /hair|tooth/i },
  'dish-soap': { q: ['dishwashing liquid'], not: /machine tablet|laundry/i },
  'shoe-polish': { q: ['shoe polish', 'nugget polish'], not: /floor|furniture|car/i },

  'bath-soap': { q: ['bath soap', 'geisha soap'], not: /dish|washing|liquid|powder|hand wash/i },
  toothpaste: { q: ['toothpaste'], not: /brush|floss|mouthwash|little teeth|kids|3to5/i },
  lotion: { q: ['body lotion', 'petroleum jelly'], not: /hair food|shampoo|sun/i },
  sanitary: { q: ['sanitary pads', 'sanitary towels'], not: /baby|incontinence|wipe/i },
  nappies: { q: ['disposable nappies', 'baby diapers'], not: /wipe|bag|cream|adult/i },
  tissues: { q: ['toilet tissue', 'toilet rolls'], not: /kitchen towel|wipe|serviette/i },

  candles: { q: ['candles'], not: /holder|birthday|scented|air|mozzie|number|good living/i },
  matches: { q: ['matches'], not: /lighter|fluid/i },
}
