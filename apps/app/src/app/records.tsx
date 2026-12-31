import { useRouter } from 'expo-router';
import { useText } from '../lib/text';
import { Button, Heading, Page } from '../ui/kit';
import { Months } from '../ui/month';

export default function AllRecords() {
  const { t } = useText();
  const router = useRouter();
  return (
    <Page>
      <Heading title={t('records.title')} back="/home">
        <Button kind="plain" onPress={() => router.navigate('/trash')}>
          {t('home.trash')}
        </Button>
      </Heading>
      <Months />
    </Page>
  );
}
