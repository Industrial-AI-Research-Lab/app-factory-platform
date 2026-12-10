import {Calculator} from 'lucide-react'
import ReviewCard from '../review/ReviewCard'
import ReviewDecisions from '../review/ReviewDecisions'
import useReviewAction from '../review/useReviewAction'
import {calculatorProposals} from '../review/reviewPayload'
import {isPending} from '../review/reviewStatus'
import {Section, TextList} from './researchParts'
import CalculatorProposal, {gapText} from './CalculatorProposal'

const DECISIONS = ['approve', 'revise', 'reject']

export default function CalculatorsReview({projectId, message, refetchMessages}) {
  const result = calculatorProposals(message.data)
  const proposals = Array.isArray(result?.proposals) ? result.proposals : []
  const gaps = Array.isArray(result?.gaps) ? result.gaps : []
  const action = useReviewAction({projectId, message, refetchMessages})
  return <ReviewCard icon={Calculator} title="Калькуляторы для утверждения" message={message} decisions={DECISIONS} json={result}
    controls={isPending(message) && <ReviewDecisions action={action} data={message.data} decisions={DECISIONS}
      approveLabel={proposals.length ? 'Утвердить и собрать калькуляторы' : 'Утвердить и продолжить без калькуляторов'}
      refineLabel="Что изменить в калькуляторах"/>}>
    {proposals.length
      ? proposals.map((proposal, index) => (
        <CalculatorProposal key={typeof proposal?.spec?.calculator_id === 'string' ? proposal.spec.calculator_id : index} proposal={proposal}/>
      ))
      : <p className="text-sm text-warning">Калькуляторы не предложены; причины — в списке кандидатов без данных</p>}
    <Section title="Кандидаты без данных">
      <TextList items={gaps.map(gapText)} empty="Все кандидаты обеспечены данными"/>
    </Section>
  </ReviewCard>
}
