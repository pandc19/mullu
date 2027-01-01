import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Heading, Page, Row } from '../ui/kit';
import { Empty, useDetail, useRestore } from '../ui/records';

export default function Trash() {
  const { t, recordName } = useText();
  const { book, change } = useBook();
  const accounts = book.accounts.filter((a) => a.deleted);
  const detail = useDetail();
  const restore = useRestore();
  return (
    <Page>
      <Heading title={t('home.trash')} back="/records" />
      {accounts.map((a) => (
        <Row
          key={a.id}
          title={a.name}
          detail={`${t('trash.account')}, ${money(a.balance, a.currency)}`}
          end={
            <Button
              kind="plain"
              onPress={() =>
                void change(
                  'PATCH',
                  `/accounts/${a.id}`,
                  { deleted: false },
                  { message: t('home.restored') },
                )
              }
            >
              {t('restore')}
            </Button>
          }
        />
      ))}
      {book.trash.map((r) => (
        <Row
          key={r.id}
          title={recordName(r, book)}
          detail={`${money(r.total, book.workspace.currency)}, ${detail(r)}`}
          end={
            <Button kind="plain" onPress={() => restore(r.id)}>
              {t('restore')}
            </Button>
          }
        />
      ))}
      {!book.trash.length && !accounts.length && <Empty>{t('trash.empty')}</Empty>}
    </Page>
  );
}
