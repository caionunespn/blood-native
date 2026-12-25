import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROLES: Record<string, string> = { search_role: 'search', email_content: 'emailAddress' }

const groups: Record<string, Record<string, string>> = {
  V: {
    VIEW: 'View', ROOT: 'RNCSafeAreaProvider', TEXT: 'Paragraph', SPAN: 'VirtualText', RAW_TEXT: 'RawText', IMAGE: 'Image',
    SCROLL: 'ScrollView', HSCROLL_ANDROID: 'AndroidHorizontalScrollView',
    HSCROLL_CONTENT_ANDROID: 'AndroidHorizontalScrollContentView',
    INPUT: 'TextInput', INPUT_ANDROID: 'AndroidTextInput', SWITCH: 'Switch', SWITCH_ANDROID: 'AndroidSwitch',
    SPINNER: 'ActivityIndicatorView', SPINNER_ANDROID: 'AndroidProgressBar',
    REFRESH: 'PullToRefreshView', REFRESH_ANDROID: 'AndroidSwipeRefreshLayout',
    STACK: 'RNSScreenStack', SCREEN: 'RNSScreen', SCREEN_CONTENT: 'RNSScreenContentWrapper', SAFE_AREA: 'RNSSafeAreaView', HEADER: 'RNSScreenStackHeaderConfig',
    HEADER_PART: 'RNSScreenStackHeaderSubview',
    SVG: 'RNSVGSvgView', SVG_ANDROID: 'RNSVGSvgViewAndroid', SVG_GROUP: 'RNSVGGroup',
    SVG_PATH: 'RNSVGPath', SVG_CIRCLE: 'RNSVGCircle', SVG_RECT: 'RNSVGRect', SVG_LINE: 'RNSVGLine',
    TABS: 'RNSTabsHostIOS', TABS_ANDROID: 'RNSTabsHostAndroid', TAB: 'RNSTabsScreenIOS', TAB_ANDROID: 'RNSTabsScreenAndroid',
  },
  K: Object.fromEntries(`flex flexGrow flexShrink flexBasis width height minWidth minHeight maxWidth maxHeight aspectRatio gap rowGap columnGap
    padding paddingHorizontal paddingVertical paddingTop paddingRight paddingBottom paddingLeft
    margin marginHorizontal marginVertical marginTop marginRight marginBottom marginLeft
    top right bottom left zIndex opacity borderRadius borderTopLeftRadius borderTopRightRadius borderBottomRightRadius borderBottomLeftRadius
    borderWidth borderTopWidth borderRightWidth borderBottomWidth borderLeftWidth transform boxShadow backgroundColor
    experimental_backgroundImage borderColor color fontSize lineHeight letterSpacing fontWeight fontFamily fontStyle
    textDecorationLine fontVariant textAlign flexDirection flexWrap alignItems alignSelf justifyContent position overflow display
    text numberOfLines ellipsizeMode allowFontScaling source src resizeMode tintColor horizontal showsVerticalScrollIndicator
    showsHorizontalScrollIndicator scrollEventThrottle keyboardDismissMode contentInsetAdjustmentBehavior automaticallyAdjustKeyboardInsets
    alwaysBounceVertical alwaysBounceHorizontal pagingEnabled snapToInterval decelerationRate sendMomentumEvents scrollEnabled bounces contentOffset
    value placeholder placeholderTextColor keyboardType returnKeyType autoCapitalize autoCorrect secureTextEntry multiline editable
    maxLength autoFocus mostRecentEventCount submitBehavior selectionColor underlineColorAndroid textContentType autoComplete
    onTintColor thumbTintColor disabled animating size hidesWhenStopped refreshing styleAttr indeterminate
    accessible accessibilityLabel accessibilityHint accessibilityRole accessibilityState testID nativeID collapsable pointerEvents
    title hidden largeTitle hideShadow headerTopInsetEnabled translucent backTitle backTitleVisible stackPresentation stackAnimation
    gestureEnabled activityState screenId titleColor largeTitleColor hideBackButton sheetAllowedDetents sheetGrabberVisible sheetCornerRadius
    hitSlop needsOffscreenAlphaCompositing renderToHardwareTextureAndroid removeClippedSubviews nestedScrollEnabled lineBreakStrategyIOS
    includeFontPadding textAlignVertical keyboardAppearance clearButtonMode enabled colors on thumbColor trackColorForTrue trackColorForFalse
    trackTintColor url uri selectable blurEffect largeTitleHideShadow topInsetEnabled progressViewOffset gestureResponseDistance nativeBackButtonDismissalEnabled preventNativeDismiss consumeTopInset type
    largeTitleBackgroundColor backButtonDisplayMode sheetLargestUndimmedDetent onLayout cursorColor selectionHandleColor statusBarStyle edges scrollToOverflowEnabled
    bbWidth bbHeight minX minY vbWidth vbHeight align meetOrSlice d cx cy r x y rx ry x1 y1 x2 y2
    fill fillOpacity fillRule stroke strokeOpacity strokeWidth strokeLinecap strokeLinejoin strokeMiterlimit propList
    navStateRequest rejectStaleNavStateUpdates tabBarTintColor screenKey isTitleUndefined badgeValue iconType iconResourceName iconImageSource
    iconImageRenderingMode imageIconResource specialEffects standardAppearance scrollEdgeAppearance nativeContainerBackgroundColor colorScheme tabBarRespectsIMEInsets maintainVisibleContentPosition fullScreenSwipeEnabled`
    .split(/\s+/).map((name) => [name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase(), name])),
  E: Object.fromEntries(`topTouchStart topTouchMove topTouchEnd topTouchCancel topScroll topScrollBeginDrag topScrollEndDrag topMomentumScrollEnd
    topChange topFocus topBlur topSubmitEditing topEndEditing topKeyPress topSelectionChange topContentSizeChange topLayout topRefresh
    topLoad topError topDismissed topHeaderBackButtonClicked topWillAppear topAppear topWillDisappear topDisappear
    topNativeDismissCancelled topInsetsChange topPressHeaderBarButtonItem topChangeText topRequestClose topShow topAccessibilityAction topAccessibilityTap topTextLayout topHeaderHeightChange
    topTabSelected`
    .split(/\s+/).map((name) => [name.slice(3).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase(), name])),
  S: Object.fromEntries(`none auto flex-start center flex-end stretch baseline space-between space-around space-evenly row column row-reverse
    column-reverse wrap nowrap absolute relative visible hidden scroll normal italic underline line-through left right justify tabular-nums
    300 400 500 600 700 800 900 cover contain fill repeat tail clip head middle on-drag interactive never automatic always scrollableAxes
    default email-address numeric phone-pad decimal-pad url web-search number-pad ascii-capable done go next search send
    sentences words characters blurAndSubmit submit newline small large button header link image text search_role switch checkbox
    ui-monospace ui-serif ui-rounded monospace serif SystemCondensed sans-serif-condensed box-none box-only push modal formSheet transparentModal fullScreenModal
    fade slide_from_right slide_from_bottom flip simple_push while-editing dark light username password oneTimeCode
    fast Normal pageSheet minimal slide_from_left
    sfSymbol template inherit newPassword email_content email password-new sms-otp`
    .split(/\s+/).map((name) => [(/^\d/.test(name) ? 'W' : '') + name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/-/g, '_').toUpperCase(), ROLES[name] ?? name])),
  C: Object.fromEntries(`focus blur setTextAndSelection scrollTo scrollToEnd setValue setNativeValue setNativeRefreshing setRefreshing flashScrollIndicators`
    .split(/\s+/).map((name) => [name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase(), name])),
}

const table: string[] = []
const lines = ['namespace native', '']
for (const [prefix, entries] of Object.entries(groups)) {
  for (const [id, name] of Object.entries(entries)) {
    let index = table.indexOf(name)
    if (index < 0) index = table.push(name) - 1
    lines.push(`pub const ${prefix}_${id}: u32 = ${index}`)
  }
  lines.push('')
}
lines.push(`pub const S_NORMAL_ATTR: u32 = ${table.indexOf('Normal')}`, '')
lines.push(`pub const NAME_COUNT: u32 = ${table.length}`, '')
lines.push(`pub const NAMES: str = "${table.join('\\n')}"`, '')
writeFileSync(fileURLToPath(new URL('../blood/native/names.blood', import.meta.url)), lines.join('\n'))
console.log(table.length, 'names')
