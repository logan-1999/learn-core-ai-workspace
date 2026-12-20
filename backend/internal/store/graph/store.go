// Package graph wraps a knowledge graph stored in Neo4j: entities as nodes,
// factual relationships between them as edges, both scoped per user the same
// way pgvector's chunks table is. This is what the GraphRAG nodes build and
// query against, as an alternative to (not a replacement for) vector search:
// a vector search finds passages that sound similar to a question, while a
// graph traversal finds facts that are structurally connected to it, even
// when the connecting passage never used the question's own wording.
package graph

import (
	"context"
	"fmt"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
)

type Store struct {
	driver neo4j.DriverWithContext
}

func New(ctx context.Context, uri, username, password string) (*Store, error) {
	driver, err := neo4j.NewDriverWithContext(uri, neo4j.BasicAuth(username, password, ""))
	if err != nil {
		return nil, fmt.Errorf("graph: connect: %w", err)
	}
	if err := driver.VerifyConnectivity(ctx); err != nil {
		return nil, fmt.Errorf("graph: verify connectivity: %w", err)
	}
	return &Store{driver: driver}, nil
}

func (s *Store) Close(ctx context.Context) {
	_ = s.driver.Close(ctx)
}

// Triple is one (subject, relation, object) fact, e.g. ("Northwind",
// "acquired", "Contoso"). Relation is stored as a property on a single generic
// :REL relationship type, not as Neo4j's own relationship type, since the
// relation text comes from an LLM's own wording and Cypher can't
// parameterize a relationship type the way it can a property value.
type Triple struct {
	Subject  string `json:"subject"`
	Relation string `json:"relation"`
	Object   string `json:"object"`
}

// UpsertTriples merges every triple's two entities and the relationship
// between them into the graph, owned by ownerEmail. MERGE (not CREATE)
// means ingesting the same fact twice, even from two different documents,
// converges on one relationship rather than piling up duplicates.
func (s *Store) UpsertTriples(ctx context.Context, triples []Triple, documentID, ownerEmail string) error {
	if len(triples) == 0 {
		return nil
	}
	rows := make([]map[string]any, len(triples))
	for i, t := range triples {
		rows[i] = map[string]any{"subject": t.Subject, "relation": t.Relation, "object": t.Object}
	}
	_, err := neo4j.ExecuteQuery(ctx, s.driver,
		`UNWIND $triples AS triple
		 MERGE (s:Entity {name: triple.subject, userEmail: $userEmail})
		 MERGE (o:Entity {name: triple.object, userEmail: $userEmail})
		 MERGE (s)-[r:REL {type: triple.relation, userEmail: $userEmail}]->(o)
		 SET r.documentId = $documentId`,
		map[string]any{"triples": rows, "userEmail": ownerEmail, "documentId": documentID},
		neo4j.EagerResultTransformer,
		neo4j.ExecuteQueryWithDatabase("neo4j"),
	)
	if err != nil {
		return fmt.Errorf("graph: upsert triples: %w", err)
	}
	return nil
}

// Neighborhood returns every fact reachable from any of the given entity
// names within hops relationship hops, owned by ownerEmail, up to limit
// facts. hops=1 is "every fact directly touching a named entity"; hops=2
// also pulls in facts about whatever those facts connect to, which is what
// makes a question like "what does the company that acquired Contoso make?"
// answerable at all: "Contoso" alone never co-occurs with "Horizon" in any one
// fact, only two hops away through "Northwind".
//
// The match is undirected ("-[r]-", not "->"), since a question might name
// either end of a stored relationship, but startNode/endNode still recover
// each fact's real original direction regardless of which side matched.
// hops is interpolated directly into the query text rather than passed as a
// parameter because Cypher's quantified relationship patterns (*1..N)
// require a literal range, not a bound parameter; it's always a small,
// server-clamped int (see graphRetrieverNode), never raw user text, so this
// carries no injection risk the way interpolating entities or ownerEmail
// would.
func (s *Store) Neighborhood(ctx context.Context, entities []string, ownerEmail string, hops, limit int) ([]Triple, error) {
	if len(entities) == 0 {
		return nil, nil
	}
	if hops < 1 {
		hops = 1
	}
	query := fmt.Sprintf(
		`MATCH p = (a:Entity {userEmail: $userEmail})-[:REL*1..%d]-(b:Entity {userEmail: $userEmail})
		 WHERE a.name IN $entities AND ALL(rel IN relationships(p) WHERE rel.userEmail = $userEmail)
		 UNWIND relationships(p) AS rel
		 RETURN DISTINCT startNode(rel).name AS subject, rel.type AS relation, endNode(rel).name AS object
		 LIMIT $limit`,
		hops,
	)
	result, err := neo4j.ExecuteQuery(ctx, s.driver,
		query,
		map[string]any{"entities": entities, "userEmail": ownerEmail, "limit": int64(limit)},
		neo4j.EagerResultTransformer,
		neo4j.ExecuteQueryWithDatabase("neo4j"),
	)
	if err != nil {
		return nil, fmt.Errorf("graph: neighborhood: %w", err)
	}

	triples := make([]Triple, 0, len(result.Records))
	for _, rec := range result.Records {
		subject, _ := rec.Get("subject")
		relation, _ := rec.Get("relation")
		object, _ := rec.Get("object")
		s1, _ := subject.(string)
		r1, _ := relation.(string)
		o1, _ := object.(string)
		triples = append(triples, Triple{Subject: s1, Relation: r1, Object: o1})
	}
	return triples, nil
}

// AllForUser returns every fact in ownerEmail's whole graph, not just the
// neighborhood of a few named entities: the data behind the "what does my
// knowledge graph actually contain" visualization, the graph equivalent of
// pgvector.Store.AllForUser. Matched with "->" (directed), not "-[r]-", since
// every fact already has a known, stored direction; there's no ambiguous
// starting entity to resolve here the way Neighborhood has.
func (s *Store) AllForUser(ctx context.Context, ownerEmail string) ([]Triple, error) {
	result, err := neo4j.ExecuteQuery(ctx, s.driver,
		`MATCH (a:Entity {userEmail: $userEmail})-[r:REL {userEmail: $userEmail}]->(b:Entity {userEmail: $userEmail})
		 RETURN a.name AS subject, r.type AS relation, b.name AS object`,
		map[string]any{"userEmail": ownerEmail},
		neo4j.EagerResultTransformer,
		neo4j.ExecuteQueryWithDatabase("neo4j"),
	)
	if err != nil {
		return nil, fmt.Errorf("graph: all for user: %w", err)
	}

	triples := make([]Triple, 0, len(result.Records))
	for _, rec := range result.Records {
		subject, _ := rec.Get("subject")
		relation, _ := rec.Get("relation")
		object, _ := rec.Get("object")
		s1, _ := subject.(string)
		r1, _ := relation.(string)
		o1, _ := object.(string)
		triples = append(triples, Triple{Subject: s1, Relation: r1, Object: o1})
	}
	return triples, nil
}

// DeleteAllForUser removes every entity (and, via DETACH DELETE, every
// relationship touching one) owned by ownerEmail: the graph equivalent of
// pgvector.Store.DeleteAllForUser, for "Clear my data".
func (s *Store) DeleteAllForUser(ctx context.Context, ownerEmail string) (int, error) {
	result, err := neo4j.ExecuteQuery(ctx, s.driver,
		`MATCH (e:Entity {userEmail: $userEmail}) DETACH DELETE e`,
		map[string]any{"userEmail": ownerEmail},
		neo4j.EagerResultTransformer,
		neo4j.ExecuteQueryWithDatabase("neo4j"),
	)
	if err != nil {
		return 0, fmt.Errorf("graph: delete all for user: %w", err)
	}
	return result.Summary.Counters().NodesDeleted(), nil
}
