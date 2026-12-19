import { UsersRound } from "lucide-react";
import { CheckField, MonthButtons, Numeric } from "@/components/ui/fields";
import { sum } from "@/domain/amounts";
import { heldMonths, myDeposit } from "@/domain/funding";
import type { Financing, Funding, LeaseLedger, RentalChoice } from "@/domain/types";
import { won } from "@/lib/format";

export function FundingSummary({ funding }: { funding: Funding }) {
  return (
    <div className="substack">
      <p>
        대출 원금 {won(funding.loanKrw)} · 자기자본 {won(funding.equityKrw)}
      </p>
      <p>
        {funding.months ? funding.months.length + "개월" : "기간 미정"} 기준 대출이자{" "}
        <strong>{won(funding.interestKrw)}</strong>
      </p>
      {funding.opportunityKrw !== undefined && (
        <p>자기자본 기회비용 {won(funding.opportunityKrw)} · 지출에서 제외</p>
      )}
    </div>
  );
}

export function FundingFields({
  room,
  ledger,
  patch,
  funding,
  error,
  priced,
}: {
  room: RentalChoice;
  ledger: LeaseLedger | null;
  patch: (update: Partial<RentalChoice>) => void;
  funding?: Funding;
  error: string;
  priced: boolean;
}) {
  const { sharing, financing } = room;
  const { loan, equityRateBps, months } = financing ?? {};
  const options = heldMonths(ledger);
  function update(change: Partial<Financing>) {
    const next = { ...financing, ...change };
    patch({ financing: next.loan || next.equityRateBps !== undefined ? next : undefined });
  }
  return (
    <section className="stack">
      <h3 data-funding="" tabIndex={-1}>
        <UsersRound />
        공동 자취와 보증금
      </h3>
      <CheckField
        checked={!!sharing}
        onCheck={(on) => patch({ sharing: on ? { people: 2 } : undefined })}
      >
        공동 자취 비용 나누기
      </CheckField>
      {sharing && (
        <div className="inset stack">
          <p>
            계약서와 월별 청구표에는 방 전체 금액을 넣으세요. 이사·중개비, 개강 전 비용, 기납부액과
            추가 지출은 본인 몫만 입력해요.
          </p>
          <Numeric
            label="나를 포함한 인원"
            unit="people"
            min={2}
            required
            value={sharing.people}
            onValue={(people) => {
              if (people !== null) patch({ sharing: { ...sharing, people } });
            }}
          />
          <CheckField
            checked={!!sharing.bps}
            onCheck={(on) => {
              const part = Math.round(10000 / sharing.people);
              patch({
                sharing: {
                  ...sharing,
                  bps: on ? { deposit: part, rent: part, bills: part } : undefined,
                },
              });
            }}
          >
            항목별로 내 비율 정하기
          </CheckField>
          {sharing.bps ? (
            <div className="fields">
              {(
                [
                  ["deposit", "보증금"],
                  ["rent", "월세"],
                  ["bills", "관리비·공과금"],
                ] as const
              ).map(([key, label]) => (
                <Numeric
                  key={key}
                  label={label + " 분담률"}
                  unit="percent"
                  required
                  value={sharing.bps![key]}
                  onValue={(n) => {
                    if (n !== null)
                      patch({ sharing: { ...sharing, bps: { ...sharing.bps!, [key]: n } } });
                  }}
                />
              ))}
            </div>
          ) : (
            <small>
              각 항목을 {sharing.people}명이 균등 분담해요. 개인별 금액은 원 단위로 반올림해요.
            </small>
          )}
          {priced && ledger && (
            <div className="note substack">
              <strong>
                내 보증금 {won(myDeposit(room))} · 기본 월세 {won(ledger.standardRentKrw)}
              </strong>
              <p>
                이번 학년도 내 월세 {won(sum(ledger.months.map((m) => m.rentKrw)))} · 관리비{" "}
                {won(sum(ledger.months.map((m) => m.billsKrw)))}
              </p>
            </div>
          )}
          <small>실제 동거 가능 여부와 분담 방식은 계약·모집 조건에서 따로 확인하세요.</small>
        </div>
      )}
      <CheckField
        checked={!!loan}
        onCheck={(on) => update({ loan: on ? { principalKrw: null, rateBps: null } : undefined })}
      >
        보증금 대출이자 반영하기
      </CheckField>
      {loan && (
        <div className="fields">
          <Numeric
            label="내 대출 원금"
            unit="man"
            value={loan.principalKrw}
            onValue={(principalKrw) => update({ loan: { ...loan, principalKrw } })}
            hint={"내 보증금 " + (priced ? won(myDeposit(room)) : "미정") + " 이내"}
          />
          <Numeric
            label="연 대출금리"
            unit="percent"
            value={loan.rateBps}
            onValue={(rateBps) => update({ loan: { ...loan, rateBps } })}
          />
        </div>
      )}
      <CheckField
        checked={equityRateBps !== undefined}
        onCheck={(on) => update({ equityRateBps: on ? null : undefined })}
      >
        자기자본 기회비용 보기
      </CheckField>
      {equityRateBps !== undefined && (
        <Numeric
          label="자기자본 연 수익률"
          unit="percent"
          value={equityRateBps}
          onValue={(equityRateBps) => update({ equityRateBps })}
          hint="내 보증금에서 대출을 뺀 돈을 다른 곳에 두었을 때의 가정이에요."
        />
      )}
      {financing && (
        <>
          <CheckField
            checked={!!months}
            onCheck={(on) => update({ months: on ? options : undefined })}
          >
            보증금 적용 월 직접 선택
          </CheckField>
          {months && (
            <MonthButtons
              label="이자·기회비용 적용 월"
              months={months}
              options={options}
              onChange={(months) => update({ months })}
            />
          )}
          {months && !months.length && (
            <p className="warn">
              바뀐 계약에서 적용할 월을 선택하세요. 선택하기 전까지 기간을 미정으로 둬요.
            </p>
          )}
          <small>
            기본은 학년도 안의 계약 청구월이에요. 부분월과 면제 월도 한 달씩 세요. 원금이 일정한
            단리 근사값이며 실제 대출 가능 여부, 상환 방식, 보증료는 포함하지 않아요.
          </small>
          {priced && funding && (
            <div className="note">
              <FundingSummary funding={funding} />
            </div>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="error" tabIndex={-1} data-invalid="true">
          {error}
        </p>
      )}
    </section>
  );
}
