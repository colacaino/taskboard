import { View } from "react-native"
import Svg, { Circle, G, Path, Rect } from "react-native-svg"

export const LogoMark = ({ size = 28 }: { size?: number }) => (
  <View aria-hidden>
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Rect width={48} height={48} rx={12} fill="#4a2bd6" />
      <G transform="rotate(-12 24 24)">
        <Circle cx={24} cy={24} r={15.5} fill="none" stroke="#fff" strokeWidth={2.6} />
        <Circle cx={24} cy={24} r={11.6} fill="none" stroke="#fff" strokeOpacity={0.55} strokeWidth={1.6} strokeDasharray="0.1 3.2" strokeLinecap="round" />
        <Path d="M17.8 24.4l4.4 4.4 8-9" fill="none" stroke="#ffb627" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      </G>
    </Svg>
  </View>
)
