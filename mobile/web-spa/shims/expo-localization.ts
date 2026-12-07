// Standalone browser shim for expo-localization.
export function getLocales() {
  const tags =
    typeof navigator !== 'undefined' && Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [typeof navigator !== 'undefined' ? navigator.language : 'en-US']
  return tags.map((tag) => {
    const [languageCode = 'en', regionCode] = tag.split('-')
    return {
      languageTag: tag,
      languageCode,
      regionCode: regionCode ?? null,
      textDirection: 'ltr',
      digitGroupingSeparator: ',',
      decimalSeparator: '.',
      measurementSystem: 'metric',
      currencyCode: 'USD',
      currencySymbol: '$',
      temperatureUnit: 'celsius'
    }
  })
}

export function getCalendars() {
  const timeZone =
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC'
  return [{ calendar: 'gregory', timeZone, uses24hourClock: true, firstWeekday: 1 }]
}
