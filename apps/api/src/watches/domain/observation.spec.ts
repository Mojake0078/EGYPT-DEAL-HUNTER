import { Observation } from './observation'

describe('Observation stock eligibility', () => {
  const base = {
    id: 'observation-1',
    watchId: 'watch-1',
    checkId: 'check-1',
    observedAt: new Date('2026-11-23T10:00:00Z'),
    shops: [
      { shop: 'amazon', status: 'found' as const },
      { shop: 'noon', status: 'found' as const },
    ],
  }

  it('never ranks unknown or out-of-stock offers ahead of confirmed stock', () => {
    const observation = Observation.fromCheck({
      ...base,
      offers: [
        {
          shop: 'unknown',
          title: 'Cheap but unknown',
          pricePiastres: 100,
          url: 'https://example.com/u',
          stockStatus: 'unknown',
          inStock: false,
        },
        {
          shop: 'out',
          title: 'Unavailable',
          pricePiastres: 200,
          url: 'https://example.com/o',
          stockStatus: 'out_of_stock',
          inStock: false,
        },
        {
          shop: 'confirmed',
          title: 'Available',
          pricePiastres: 300,
          url: 'https://example.com/c',
          stockStatus: 'in_stock',
          inStock: true,
        },
      ],
    })

    expect(observation.lowest?.shop).toBe('confirmed')
  })

  it('does not report a lowest offer when every listing has unknown stock', () => {
    const observation = Observation.fromCheck({
      ...base,
      offers: [
        {
          shop: 'unknown',
          title: 'Maybe available',
          pricePiastres: 100,
          url: 'https://example.com/u',
          stockStatus: 'unknown',
          inStock: false,
        },
      ],
    })

    expect(observation.lowest).toBeNull()
  })

  it('headlines the product asked for, not a cheaper near match', () => {
    const observation = Observation.fromCheck({
      id: 'o9',
      watchId: 'w1',
      checkId: 'c9',
      observedAt: new Date('2026-01-01T00:00:00Z'),
      query: 'Ariel 8kg',
      offers: [
        {
          shop: 'noon',
          title: 'Ariel Gel with Lavender Scent - 3.6L (Equivalent to 8kg Powder)',
          pricePiastres: 42_500,
          url: 'https://noon/gel',
          inStock: true,
          stockStatus: 'in_stock',
        },
        {
          shop: 'amazon',
          title: 'Ariel Automatic Detergent Powder Bukhoor 8 KG',
          pricePiastres: 47_900,
          url: 'https://amazon/powder',
          inStock: true,
          stockStatus: 'in_stock',
        },
      ],
      shops: [
        { shop: 'noon', status: 'found' },
        { shop: 'amazon', status: 'found' },
      ],
    })
    expect(observation.lowest?.shop).toBe('amazon')
    expect(observation.lowest?.pricePiastres).toBe(47_900)
    // The cheaper gel stays visible, clearly apart from the answer.
    expect(observation.cheapestNear?.shop).toBe('noon')
    expect(observation.cheapestNear?.pricePiastres).toBe(42_500)
  })

  it('matches an Arabic query against the English title of the same product', () => {
    const observation = Observation.fromCheck({
      id: 'o10',
      watchId: 'w1',
      checkId: 'c10',
      observedAt: new Date('2026-01-01T00:00:00Z'),
      query: 'Ariel مسحوق غسيل 8 كجم',
      offers: [
        {
          shop: 'noon',
          title: 'Ariel Power Gel Automatic Liquid Laundry Detergent 3.6L',
          pricePiastres: 40_000,
          url: 'https://noon/gel',
          inStock: true,
          stockStatus: 'in_stock',
        },
        {
          shop: 'amazon',
          title: 'Ariel Automatic Detergent Powder Bukhoor 8 KG',
          pricePiastres: 47_900,
          url: 'https://amazon/powder',
          inStock: true,
          stockStatus: 'in_stock',
        },
      ],
      shops: [
        { shop: 'noon', status: 'found' },
        { shop: 'amazon', status: 'found' },
      ],
    })
    expect(observation.lowest?.shop).toBe('amazon')
    expect(observation.cheapestNear?.shop).toBe('noon')
  })
})
