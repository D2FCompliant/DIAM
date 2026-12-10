const cyber = [
  "Sur un compte standard et un compte privilégié, vérifier que le second facteur est exigé. Sur un compte révoqué, vérifier le refus. Conserver la trace horodatée de chaque résultat.",
  "Partir d’un identifiant de facture connu, retrouver les événements associés dans le journal et comparer les entrées originales au relevé restitué.",
  "Relever les versions de protocole effectivement proposées et vérifier la chaîne, la validité et le statut de révocation du certificat de l’environnement examiné.",
  "Après une interruption contrôlée et un rejeu, rapprocher les messages de la facture source. Vérifier que le traitement aboutit une seule fois.",
  "Avec deux comptes de recette appartenant à des locataires différents, vérifier que chaque compte accède uniquement aux pièces de son locataire. Conserver les décisions d’accès.",
  "Comparer les accès de maintenance effectifs aux clauses et au périmètre autorisé. Vérifier sur des journaux échantillonnés que l’accès non autorisé est refusé.",
  "Comparer la décision de qualification et ses annexes aux services, régions et fonctions effectivement utilisés. Identifier explicitement toute fonction hors périmètre.",
  "Vérifier la validité du certificat ISO/IEC 27001, l’entité, les sites et services couverts. Rapprocher les écarts de l’audit et les éléments de clôture.",
  "Restituer un objet archivé sélectionné, comparer son empreinte à celle déposée et vérifier le reçu SAE ainsi que la durée de conservation appliquée.",
  "Exécuter un export de sortie sur un dossier échantillonné. Contrôler sa lisibilité et rapprocher le nombre d’objets et les empreintes avec l’inventaire de départ.",
  "Sur un incident documenté ou un exercice tracé, retrouver la détection, l’escalade, l’évaluation de la notification et la clôture dans la chronologie.",
  "Rapprocher chaque constat du rapport de test d’intrusion de la correction livrée et du résultat de contre-test. Identifier les écarts toujours ouverts.",
  "Lors d’un exercice documenté, mesurer le délai de restauration et la perte de données. Comparer les mesures aux objectifs RTO et RPO applicables.",
  "Pour chaque fournisseur critique retenu, rapprocher l’inventaire, les droits de support et le contrat. Documenter les écarts et restrictions vérifiés.",
  "Recalculer la disponibilité sur la période documentée à partir des mesures et des incidents, puis la comparer au seuil du SLA applicable.",
  "Rapprocher les services de confiance utilisés, leur qualification applicable et les éléments de certificat, révocation et horodatage des transactions sélectionnées.",
  "Sur un message invalide dans l’environnement de recette, vérifier son isolement et son absence de circulation normale. Rapprocher alertes, quarantaine et journal."
];

const statusCriteria = {
  200:"Retrouver le dépôt horodaté, émis par l’acteur attendu, et le relier à la facture et à l’accusé de prise en charge.",
  201:"Vérifier que l’événement d’émission suit le dépôt et qu’il est corrélé à la transmission effective.",
  202:"Relier l’événement de réception au message remis à la plateforme destinataire et à son accusé.",
  203:"Confirmer que la mise à disposition est postérieure à la réception et que la facture est effectivement accessible au destinataire.",
  204:"Retrouver l’événement de prise en charge et la décision initiale associée, sans effet supplémentaire lors du rejeu.",
  205:"Rapprocher l’approbation complète de l’acteur autorisé et de la facture inchangée.",
  206:"Vérifier que l’approbation partielle restitue la décision et les montants concernés sans altération de la facture.",
  207:"Vérifier la restitution du motif du litige et sa corrélation avec la facture concernée.",
  208:"Vérifier que la suspension et son motif sont restitués sans progression non autorisée du flux.",
  209:"Rapprocher l’événement de complément de la suspension d’origine et vérifier la reprise prévue.",
  210:"Vérifier la restitution du refus métier motivé au vendeur et l’absence de confusion avec un rejet technique.",
  211:"Rapprocher la déclaration de paiement de la facture, de sa date et du montant transmis.",
  212:"Rapprocher facture, date, montant encaissé et statut restitué. Vérifier le solde en cas de paiement partiel.",
  213:"Vérifier le rejet motivé de l’acteur attendu, sa restitution corrélée et l’arrêt du flux nominal."
};

const routes = [
 "Rapprocher les événements du dépôt à la mise à disposition et vérifier la présence d’un accusé pour chaque transmission.",
 "Observer le rejet technique et vérifier que le destinataire n’accède pas à une facture rejetée.",
 "Rapprocher le refus motivé transmis par le destinataire et la restitution au vendeur.",
 "Vérifier que la résolution reprend l’identifiant du litige et que seul l’acteur habilité la transmet.",
 "Relier complément et reprise à la suspension d’origine et contrôler l’absence de reprise prématurée.",
 "Comparer les données avant et après l’approbation partielle et vérifier l’absence d’altération de la facture."
];

export function actionAcceptance(test, kind) {
  if (test.acceptance_criteria?.trim()) return test.acceptance_criteria;
  if (kind === "cyber") return cyber[Number(test.id?.match(/^CYB-(\d+)$/)?.[1])-1] || test.countertest || "";
  if (/^CDV-\d+$/.test(test.id || "")) return statusCriteria[test.code ?? Number(test.id.slice(4))] || test.expected || "";
  if (/^PAR-\d+$/.test(test.id || "")) return routes[Number(test.id.slice(4))-1] || test.expected || "";
  if (/^REJ-\d+$/.test(test.id || "")) return `Pour le cas « ${test.title} », vérifier le motif, l’horodatage, la corrélation et la restitution du rejet. Confirmer l’absence de poursuite du flux nominal.`;
  return test.transition_rule || test.countertest || test.expected || "";
}

export function actionPriority(test, control, kind) {
  if (test.priority) return test.priority;
  if (["FAIL","NON_COMPLIANT"].includes(test.effective)) return "P1 proposé";
  if (kind === "lifecycle" && [200,210,212,213].includes(test.code)) return "P1 proposé";
  if (test.effective === "NOT_STARTED" && /^(?:CRITICAL|CRITIQUE)$/i.test(control?.qualification_base || "")) return "P1 proposé";
  if (kind === "lifecycle" && [201,202,203,204,205,206,207,208,209,211].includes(test.code)) return "P2 proposé";
  return "";
}
