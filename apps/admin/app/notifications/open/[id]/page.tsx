import NotificationDestination from "./NotificationDestination";

export default function OpenNotificationPage({ params }: { params: { id: string } }) {
  return <NotificationDestination id={params.id} />;
}
