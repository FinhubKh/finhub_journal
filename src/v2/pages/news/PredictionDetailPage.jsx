import { useParams } from 'react-router-dom';

/** Stub — Task 6 replaces with full prediction detail UI. */
export default function PredictionDetailPage() {
  const { eventId } = useParams();
  return <p className="v2-page-pad">Prediction detail: {eventId}</p>;
}