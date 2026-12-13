import SpatialBoard, { type Props } from './SpatialBoard';
import { startVillage } from './village-runtime.js';
export default function Village(props: Props) {
  return <SpatialBoard {...props} create={startVillage} />;
}
