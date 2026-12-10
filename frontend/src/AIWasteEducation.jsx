
import { useState } from "react";

const lessons = [
  {
    name: "Wet Waste",
    icon: "🥬",
    color: "#e8f5e9",
    description: "Organic waste that can decompose naturally.",
    examples: "Vegetable peels, fruit waste, leftover food and tea leaves.",
    tips: "Keep wet waste in a separate covered bin. Compost suitable food and garden waste."
  },
  {
    name: "Dry Waste",
    icon: "📦",
    color: "#fff4df",
    description: "Non-wet household waste that may be reusable or recyclable.",
    examples: "Clean packaging, cardboard and certain household materials.",
    tips: "Keep dry waste clean and dry. Separate recyclable materials before disposal."
  },
  {
    name: "Plastic",
    icon: "🥤",
    color: "#e3f2fd",
    description: "Plastic items that may be recyclable depending on their type.",
    examples: "Plastic bottles, containers and packaging.",
    tips: "Empty and rinse recyclable containers. Follow your local recycling guidelines."
  },
  {
    name: "Metal",
    icon: "🥫",
    color: "#f3e5f5",
    description: "Metal materials that can often be recycled.",
    examples: "Aluminium cans, steel tins and metal containers.",
    tips: "Keep metal items separate and empty. Handle sharp edges carefully."
  },
  {
    name: "Paper",
    icon: "📄",
    color: "#fff8e1",
    description: "Paper-based materials that can often be recycled.",
    examples: "Newspapers, notebooks, cardboard and office paper.",
    tips: "Keep paper dry and free from food contamination before recycling."
  }
];

const quizQuestions = [
  {
    question: "Where should vegetable peels generally go?",
    options: ["Wet Waste", "Metal", "Plastic", "E-waste"],
    answer: "Wet Waste"
  },
  {
    question: "What should you do before recycling a plastic bottle?",
    options: [
      "Fill it with water",
      "Empty and rinse it",
      "Mix it with food waste",
      "Burn it"
    ],
    answer: "Empty and rinse it"
  },
  {
    question: "Which material should be kept dry for recycling?",
    options: ["Leftover food", "Wet leaves", "Paper", "Fruit peels"],
    answer: "Paper"
  },
  {
    question: "Which of these is a metal waste item?",
    options: ["Banana peel", "Aluminium can", "Newspaper", "Plastic bag"],
    answer: "Aluminium can"
  },
  {
    question: "What is composting mainly used for?",
    options: [
      "Processing organic waste",
      "Making plastic",
      "Burning metal",
      "Mixing electronic waste"
    ],
    answer: "Processing organic waste"
  }
];

function AIWasteEducation({ currentUser }) {
  const [selectedLesson, setSelectedLesson] = useState(lessons[0]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState("");
  const [score, setScore] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);

  const [chatInput, setChatInput] = useState("");

  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: "Hello! I am EcoAI. Ask me about waste segregation, recycling or composting."
    }
  ]);

  const [chatLoading, setChatLoading] = useState(false);

  // AI CHATBOT WITH FIREBASE AUTHENTICATION
  const sendQuestion = async () => {
    const question = chatInput.trim();

    if (!question || chatLoading) return;

    // Check Firebase logged-in user
    if (!currentUser) {
      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          text: "Please login to use EcoAI."
        }
      ]);
      return;
    }

    setMessages((old) => [
      ...old,
      {
        role: "user",
        text: question
      }
    ]);

    setChatInput("");
    setChatLoading(true);

    try {
      // Get Firebase ID token
      const token = await currentUser.getIdToken();

      // Send question to backend
      const response = await fetch(
        "http://localhost:5000/api/ai-education",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({
            question
          })
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success || !data.answer) {
        throw new Error(
          data.message || "EcoAI could not answer right now."
        );
      }

      // Display AI answer
      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          text: data.answer
        }
      ]);

    } catch (error) {
      console.error("EcoAI Error:", error);

      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          text: error.message || "Unable to connect to EcoAI. Please try again."
        }
      ]);

    } finally {
      setChatLoading(false);
    }
  };

  // QUIZ SUBMISSION
  const submitAnswer = () => {
    if (!selectedAnswer || quizFinished) return;

    const correct =
      selectedAnswer === quizQuestions[questionIndex].answer;

    const updatedScore = score + (correct ? 1 : 0);

    setScore(updatedScore);

    if (questionIndex === quizQuestions.length - 1) {
      setQuizFinished(true);
    } else {
      setQuestionIndex((old) => old + 1);
      setSelectedAnswer("");
    }
  };

  // RESTART QUIZ
  const restartQuiz = () => {
    setQuestionIndex(0);
    setSelectedAnswer("");
    setScore(0);
    setQuizFinished(false);
  };

  const currentQuestion = quizQuestions[questionIndex];

  return (
    <div className="education-page">

      {/* EDUCATION HERO */}
      <section className="education-hero">
        <div>
          <span className="education-tag">
            🌱 LEARN • RECYCLE • REPEAT
          </span>

          <h1>Welcome to Eco Learning!</h1>

          <p>
            Learn how to segregate waste, discover recycling tips
            and build sustainable habits with EcoScan.
          </p>
        </div>

        <div className="education-hero-icon">
          🌍
        </div>
      </section>

      {/* WASTE LEARNING CENTRE */}
      <section className="education-section">
        <div className="education-heading">
          <div>
            <h2>♻ Waste Learning Centre</h2>
            <p>
              Select a category to learn how to manage that waste.
            </p>
          </div>
        </div>

        <div className="education-categories">
          {lessons.map((lesson) => (
            <button
              key={lesson.name}
              className={
                selectedLesson.name === lesson.name
                  ? "education-category active"
                  : "education-category"
              }
              onClick={() => setSelectedLesson(lesson)}
            >
              <span>{lesson.icon}</span>
              <strong>{lesson.name}</strong>
            </button>
          ))}
        </div>

        <div className="education-lesson">
          <div
            className="education-lesson-icon"
            style={{ background: selectedLesson.color }}
          >
            {selectedLesson.icon}
          </div>

          <div>
            <h3>{selectedLesson.name}</h3>

            <p>{selectedLesson.description}</p>

            <p>
              <strong>Examples:</strong> {selectedLesson.examples}
            </p>

            <p>
              <strong>How to manage it:</strong> {selectedLesson.tips}
            </p>
          </div>
        </div>
      </section>

      {/* RECYCLING TIPS */}
      <section className="education-section">
        <div className="education-heading">
          <div>
            <h2>💡 Smart Recycling Tips</h2>
            <p>
              Simple habits that can make a positive difference.
            </p>
          </div>
        </div>

        <div className="education-tips">
          <article className="education-tip-card">
            <span>🥗</span>
            <h3>Compost Organic Waste</h3>
            <p>
              Use suitable fruit and vegetable scraps to make compost.
            </p>
          </article>

          <article className="education-tip-card">
            <span>🧴</span>
            <h3>Clean Recyclables</h3>
            <p>
              Empty and rinse containers before placing them for recycling.
            </p>
          </article>

          <article className="education-tip-card">
            <span>📰</span>
            <h3>Reuse Paper</h3>
            <p>
              Use both sides of paper and recycle clean, dry paper materials.
            </p>
          </article>

          <article className="education-tip-card">
            <span>🛍️</span>
            <h3>Reduce Single-use Items</h3>
            <p>
              Choose reusable bags and bottles whenever practical.
            </p>
          </article>
        </div>
      </section>

      {/* ASK ECOAI CHATBOT */}
      <section className="education-section">
        <div className="education-heading">
          <div>
            <h2>🤖 Ask EcoAI</h2>
            <p>
              Your AI assistant for waste management questions.
            </p>
          </div>

          <span className="ai-badge">
            AI POWERED
          </span>
        </div>

        <div className="eco-chat">
          <div className="eco-chat-messages">
            {messages.map((message, index) => (
              <div
                key={index}
                className={`eco-chat-message ${message.role}`}
              >
                <strong>
                  {message.role === "user" ? "You" : "EcoAI"}
                </strong>

                <p>{message.text}</p>
              </div>
            ))}

            {chatLoading && (
              <div className="eco-chat-message assistant">
                <strong>EcoAI</strong>
                <p>Thinking...</p>
              </div>
            )}
          </div>

          <form
            className="eco-chat-form"
            onSubmit={(event) => {
              event.preventDefault();
              sendQuestion();
            }}
          >
            <input
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value)}
              placeholder="Ask about recycling, waste segregation..."
              maxLength={500}
              disabled={chatLoading}
            />

            <button
              type="submit"
              className="primary-btn"
              disabled={!chatInput.trim() || chatLoading}
            >
              {chatLoading ? "Sending..." : "Send →"}
            </button>
          </form>
        </div>
      </section>

      {/* ECO KNOWLEDGE QUIZ */}
      <section className="education-section">
        <div className="education-heading">
          <div>
            <h2>🧠 Eco Knowledge Quiz</h2>
            <p>
              Test what you have learned about waste management.
            </p>
          </div>

          <span className="ai-badge">
            {quizFinished
              ? "COMPLETED"
              : `${questionIndex + 1}/${quizQuestions.length}`}
          </span>
        </div>

        <div className="eco-quiz">
          {quizFinished ? (
            <div className="eco-quiz-result">
              <span>🏆</span>

              <h2>Quiz Completed!</h2>

              <p>
                Your score:{" "}
                <strong>
                  {score} / {quizQuestions.length}
                </strong>
              </p>

              <p>
                {score >= 4
                  ? "Excellent work! You know your waste segregation."
                  : "Good effort! Review the learning guide and try again."}
              </p>

              <button
                className="primary-btn"
                onClick={restartQuiz}
              >
                ↻ Try Again
              </button>
            </div>
          ) : (
            <>
              <p className="eco-quiz-count">
                Question {questionIndex + 1} of {quizQuestions.length}
              </p>

              <h3>{currentQuestion.question}</h3>

              <div className="eco-quiz-options">
                {currentQuestion.options.map((option) => (
                  <button
                    key={option}
                    className={
                      selectedAnswer === option
                        ? "eco-quiz-option selected"
                        : "eco-quiz-option"
                    }
                    onClick={() => setSelectedAnswer(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>

              <button
                className="primary-btn"
                disabled={!selectedAnswer}
                onClick={submitAnswer}
              >
                {questionIndex === quizQuestions.length - 1
                  ? "Finish Quiz"
                  : "Next Question →"}
              </button>
            </>
          )}
        </div>
      </section>

    </div>
  );
}

export default AIWasteEducation;
