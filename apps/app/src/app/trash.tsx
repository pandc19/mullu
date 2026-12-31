import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Heading, Page, Row } from '../ui/kit';
import { Empty, useDetail, useRestore } from '../ui/records';

export default function Trash() {
  const { t, recordName } = useText();
  const { book } = useBook();
  const detail = useDetail();
  const restore = useRestore();
  return (
    <Page>
      <Heading title={t('home.trash')} back="/records" />
      {book.trash.map((r) => (
        <Row
          key={r.id}
          title={recordName(r, book)}
          detail={`${money(r.amount, book.workspace.currency)}, ${detail(r)}`}
          recurring={r.recurring}
          end={
            r.recurring ? null : (
              <Button kind="plain" onPress={() => restore(r.id)}>
                {t('restore')}
              </Button>
            )
          }
        />
      ))}
      {!book.trash.length && <Empty>{t('trash.empty')}</Empty>}
    </Page>
  );
}
